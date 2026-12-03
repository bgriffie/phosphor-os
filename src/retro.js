/* Retro TV (v2.6): channels of old TV inside phosphor.os, from public-domain shows on the Internet Archive.
   Floyd wanted Spelunkr inside the OS; spelunkr.tv refuses to run inside other apps, so this is our own take
   on the idea. Each channel is an Internet Archive collection. Everyone on a channel sees the same thing:
   the clock picks the show (one per half-hour slot) and how far into it we are. */
(() => {
  const $ = s => document.querySelector(s);
  const IA = 'https://archive.org';
  const BASE = [
    { n: 2, name: 'Classic TV', q: 'collection:classic_tv' },
    { n: 3, name: 'Cartoons', q: 'collection:classic_cartoons' },
    { n: 4, name: 'Sci-Fi & Horror', q: 'collection:SciFi_Horror' },
    { n: 5, name: 'Film Noir', q: 'collection:Film_Noir' },
    { n: 6, name: 'Old Films', q: 'collection:prelinger' },
  ];
  // v2.6: official full-episode YouTube channels, played as their uploads playlist (UU + channel id) in a
  // control-less player so it reads like broadcast TV. Floyd can add more by pasting a playlist link (from 20 up).
  const YT = [
    ['Garfield & Friends', 'UCBmgiPm4j50Z9zNTsUmb9Xw'], ['Clifford', 'UCqu9w7Mw14mAUQMzcyV3D4A'],
    ['Inspector Gadget', 'UCI-lg_sDdzBtYKVpebqasIA'], ['Power Rangers', 'UCpgxmlXoDtkYzRQ4cJgCT5A'],
    ['Popeye', 'UCqvXAiNyn8pd9SVPclWfJTg'], ['Wild Kratts', 'UCxEmDFo1yUbbxjEb9RjitVA'],
    ['Totally Spies!', 'UCeuCusk31pZdvI8ap69A2DA'], ['Code Lyoko', 'UCn9zTBZVl6lu72s-6fXttZg'],
    ['Mr. Bean', 'UCkAGrHCLFmlK3H2kd6isipg'], ['Fairly OddParents', 'UCA8OH52te7LLg_O9T7lZFEA'],
    ['Ben 10', 'UCoWgc1mqe-bcfb_lem7EyOg'],
  ];
  const SEARCH = [['The X-Files', 'title:("x-files" OR "x files")'], ['Scooby-Doo', 'title:(scooby)'], ['Adult Swim', '"adult swim"']];
  const CHANNELS = [];
  function rebuild() {
    CHANNELS.length = 0; BASE.forEach(c => CHANNELS.push(c));
    YT.forEach(([name, id], i) => CHANNELS.push({ n: 7 + i, name, yt: 'UU' + id.slice(2) }));
    // v2.8: like Spelunkr, channels can be any Internet Archive search, not only its public-domain collections
    SEARCH.forEach(([name, q], i) => CHANNELS.push({ n: 18 + i, name, q }));
    load('yt', []).forEach((c, i) => CHANNELS.push(c.q ? { n: 30 + i, name: c.name, q: c.q, mine: true, key: c.q } : { n: 30 + i, name: c.name, yt: c.list, mine: true, key: c.list }));
  }
  function ytList(link) {
    const m = /[?&]list=([\w-]{10,})/.exec(link); if (m) return m[1];
    const u = /\/channel\/UC([\w-]{22})/.exec(link); if (u) return 'UU' + u[1];   // a channel's uploads playlist
    return null;
  }
  const SLOT = 30 * 60;   // seconds per show slot
  const KEY = 'phosphor-os:data:retro-';
  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(KEY + k)); return v == null ? d : v; } catch { return d; } };
  const save = (k, v) => { try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch {} };
  rebuild();
  let ch = Math.min(load('ch', 0), CHANNELS.length - 1), tuned = 0;

  // The channel's line-up: the collection's 40 most-watched videos, kept for a day so it stays the same
  async function lineup(c) {
    const cached = load('lu-' + c.n, null);
    if (cached && Date.now() - cached.at < 864e5 && cached.ids.length) return cached.ids;
    const u = IA + '/advancedsearch.php?q=' + encodeURIComponent(c.q + ' AND mediatype:movies') +
      '&fl[]=identifier&sort[]=downloads+desc&rows=40&output=json';
    const r = await fetch(u); if (!r.ok) throw new Error('The Internet Archive didn\'t answer (' + r.status + ').');
    const ids = ((await r.json()).response.docs || []).map(d => d.identifier).sort();
    if (!ids.length) throw new Error('This channel is off the air right now.');
    save('lu-' + c.n, { at: Date.now(), ids });
    return ids;
  }
  // A playable MP4 of one show, and its length
  async function show(id) {
    const r = await fetch(IA + '/metadata/' + encodeURIComponent(id)); if (!r.ok) throw new Error('Show not found.');
    const m = await r.json(), files = (m.files || []).filter(f => /\.mp4$/i.test(f.name));
    const f = files.find(f => /512kb/i.test(f.name)) || files.find(f => /h\.264/i.test(f.format || '')) || files[0];
    if (!f) return null;
    return { url: IA + '/download/' + encodeURIComponent(id) + '/' + f.name.split('/').map(encodeURIComponent).join('/'),
      title: (m.metadata && [].concat(m.metadata.title)[0]) || id, len: parseFloat(f.length) || 0 };
  }

  const vid = () => $('#rt-video');
  const setText = (sel, t) => { const el = $(sel); if (el) el.textContent = t; };
  const nowT = {};   // last title seen on each channel, for the guide
  function staticOn(on) { const s = $('#rt-static'); if (s) s.hidden = !on; }
  let bugT;
  function bug(c) { const b = $('#rt-bug'); b.textContent = c.n + '  ' + c.name; b.hidden = false; clearTimeout(bugT); bugT = setTimeout(() => { b.hidden = true; }, 3000); }
  function nowPlaying(t) { const c = CHANNELS[ch]; if (c) nowT[c.n] = t; setText('#rt-title', t); drawGuide(); }

  // ---- YouTube (IFrame API, no controls) ----
  let ytP = null, ytApiP = null, sound = false, seekFix = false;
  function ytApi() {
    return ytApiP || (ytApiP = new Promise(res => {
      window.onYouTubeIframeAPIReady = res;
      const sc = document.createElement('script'); sc.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(sc);
    }));
  }
  function ytShow(on) { const f = $('#rt-yt'); if (f) f.style.visibility = on ? 'visible' : 'hidden'; vid().hidden = on; $('#rt-tap').hidden = !on || sound; }
  function ytState(e) {
    if (e.data === 1) {
      staticOn(false); const d = ytP.getVideoData(); if (d && d.title) nowPlaying(d.title);
      if (seekFix) { seekFix = false; const dur = ytP.getDuration(), into = Date.now() / 1000 % SLOT; if (dur > 30 && ytP.getCurrentTime() > dur - 10) ytP.seekTo(into % (dur - 10), true); }
    } else if (e.data === 3 || e.data === -1) staticOn(true);
  }
  async function ytTune(c, slotShift, my) {
    await ytApi(); if (my !== tuned) return;
    const now = Date.now() / 1000, idx = (Math.floor(now / SLOT) + slotShift) % 20, into = Math.floor(now % SLOT);
    if (!ytP) {
      const host = document.createElement('div'); host.id = 'rt-yt'; $('#rt-screen').insertBefore(host, $('#rt-static'));
      ytP = await new Promise(res => { const p = new YT.Player('rt-yt', { width: '100%', height: '100%',
        playerVars: { controls: 0, disablekb: 1, fs: 0, iv_load_policy: 3, modestbranding: 1, playsinline: 1, rel: 0, autoplay: 1, mute: 1 },
        events: { onReady: () => res(p), onStateChange: ytState, onError: () => { try { p.nextVideo(); } catch {} } } }); });
      if (my !== tuned) return;
    }
    ytShow(true); seekFix = true;
    if (sound) ytP.unMute(); else ytP.mute();
    ytP.loadPlaylist({ list: c.yt, listType: 'playlist', index: idx, startSeconds: into });
  }

  async function tune(i, slotShift = 0) {
    ch = (i + CHANNELS.length) % CHANNELS.length; save('ch', ch);
    const c = CHANNELS[ch], my = ++tuned, v = vid();
    setText('#rt-num', 'CH ' + c.n); setText('#rt-name', c.name); setText('#rt-title', nowT[c.n] || ''); setText('#rt-msg', '');
    $('#rt-del').hidden = !c.mine; drawGuide(); bug(c);
    staticOn(true); v.pause();
    if (c.yt) { try { await ytTune(c, slotShift, my); } catch { if (my === tuned) setText('#rt-msg', 'No signal.'); } return; }
    if (ytP) { try { ytP.stopVideo(); } catch {} ytShow(false); }
    try {
      const ids = await lineup(c), now = Date.now() / 1000;
      for (let k = 0; k < 3; k++) {   // up to 3 shows in case one has no playable video
        const slot = Math.floor(now / SLOT) + slotShift + k, s = await show(ids[slot % ids.length]);
        if (my !== tuned) return;
        if (!s) continue;
        const into = now % SLOT;
        v.src = s.url; v.dataset.shift = String(slotShift + k);
        nowPlaying(s.title);
        v.addEventListener('loadedmetadata', () => { const d = v.duration || s.len; if (d && isFinite(d)) v.currentTime = slotShift ? 0 : into % Math.max(1, d - 5); }, { once: true });
        await v.play().catch(() => setText('#rt-msg', 'Tap the picture to play.'));
        return;
      }
      throw new Error('Nothing playable on this channel right now.');
    } catch (e) { if (my === tuned) { setText('#rt-title', 'Off the air'); setText('#rt-msg', /fetch|network|load failed/i.test(e.message || '') ? 'No signal.' : (e.message || 'No signal.')); } }
  }

  function drawGuide() {
    const g = $('#rt-chans'); if (!g) return;
    g.innerHTML = CHANNELS.map((c, i) => `<button class="rt-row" data-ch="${i}" aria-current="${i === ch}"><b>${c.n}</b><span></span><small></small></button>`).join('');
    g.querySelectorAll('[data-ch]').forEach((b, i) => { const c = CHANNELS[i]; b.children[1].textContent = c.name; b.children[2].textContent = nowT[c.n] || ''; });
  }
  function init() {
    if (init.done) return; init.done = true;
    const v = vid();
    drawGuide();
    $('#rt-add').addEventListener('click', () => { const f = $('#rt-form'); f.hidden = !f.hidden; if (!f.hidden) $('#rt-link').focus(); });
    $('#rt-form').addEventListener('submit', e => {
      e.preventDefault();
      const raw = $('#rt-link').value.trim(), list = ytList(raw), name = $('#rt-cname').value.trim();
      if (!raw) return;
      if (!list && /^https?:/i.test(raw)) { setText('#rt-msg', 'Paste a playlist link (it has "list=" in it), or type a show name.'); return; }
      const all = load('yt', []);
      all.push(list ? { name: name || 'My channel ' + (all.length + 1), list } : { name: name || raw, q: 'title:(' + raw.replace(/[()":]/g, ' ') + ')' });
      save('yt', all);
      $('#rt-form').reset(); $('#rt-form').hidden = true; rebuild(); tune(CHANNELS.length - 1);
    });
    $('#rt-del').addEventListener('click', () => {
      const c = CHANNELS[ch]; if (!c || !c.mine) return;
      save('yt', load('yt', []).filter(x => (x.q || x.list) !== c.key)); rebuild(); tune(0);
    });
    $('#rt-chans').addEventListener('click', e => { const b = e.target.closest('[data-ch]'); if (b) tune(+b.dataset.ch); });
    $('#rt-up').addEventListener('click', () => tune(ch + 1));
    $('#rt-down').addEventListener('click', () => tune(ch - 1));
    $('#rt-tap').addEventListener('click', () => { sound = true; $('#rt-tap').hidden = true; if (ytP) { ytP.unMute(); ytP.playVideo(); } });
    $('#rt-screen').addEventListener('click', e => { if (e.target.closest('#rt-tap') || !v.src || v.hidden) return; if (v.paused) v.play().then(() => setText('#rt-msg', '')).catch(() => {}); else v.pause(); });
    v.addEventListener('playing', () => staticOn(false));
    v.addEventListener('waiting', () => staticOn(true));
    v.addEventListener('ended', () => tune(ch, (+v.dataset.shift || 0) + 1));   // next show on the same channel
    v.addEventListener('error', () => { if (v.src && !v.hidden) setText('#rt-msg', 'That show wouldn\'t play. Try another channel.'); });
  }
  const onRoute = r => {
    if (r === '/retro') { init(); if (!vid().src && !ytP) tune(ch); else if (ytP && CHANNELS[ch].yt) ytP.playVideo(); }
    else if (init.done) { if (!vid().paused) vid().pause(); if (ytP) try { ytP.pauseVideo(); } catch {} }   // leaving the page stops the sound
  };
  PH.on('route', onRoute);
  onRoute(location.hash.replace(/^#/, '') || '/');   // the first route event may have fired already
})();
