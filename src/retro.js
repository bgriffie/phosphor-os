/* Retro TV (v3.0): a 90s/00s cable box inside phosphor.os, in the spirit of Spelunkr.
   Channels are Internet Archive searches and collections, plus official full-episode YouTube channels.
   Everyone on a channel sees the same thing: the clock picks the show (one per half-hour slot) and how far in.
   The page is a TV Guide-channel style grid with the picture on top; tap the picture for full screen. */
(() => {
  const $ = s => document.querySelector(s);
  const IA = 'https://archive.org';
  const SLOT = 30 * 60;
  const KEY = 'phosphor-os:data:retro-';
  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(KEY + k)); return v == null ? d : v; } catch { return d; } };
  const save = (k, v) => { try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch {} };
  const esc = t => String(t).replace(/[()":\\]/g, ' ').trim();
  const T = name => 'title:("' + esc(name) + '")';

  // ---- the line-up ----
  const SEARCH = [
    ['Cartoon Network', '"cartoon network"'], ['Nickelodeon', 'nickelodeon'], ['Adult Swim', '"adult swim"'], ['Toonami', 'toonami'],
    ['Saturday Morning', '"saturday morning cartoons" OR "saturday morning"'], ['MTV', 'title:(mtv)'],
    ['90s Commercials', '"90s commercials" OR "1990s commercials"'], ['00s Commercials', '"2000s commercials" OR "early 2000s commercials"'],
    ['Toy Ads', '"toy commercials"'],
    ['The X-Files', 'title:("x-files" OR "x files")'], ['Scooby-Doo', 'title:(scooby)'], ['The Simpsons', T('The Simpsons')],
    ['Futurama', T('Futurama')], ['King of the Hill', T('King of the Hill')], ['SpongeBob', 'title:(spongebob)'],
    ['Rugrats', T('Rugrats')], ['Hey Arnold!', T('Hey Arnold')], ["Dexter's Lab", 'title:("dexter\'s laboratory" OR "dexters laboratory")'],
    ['Powerpuff Girls', T('Powerpuff Girls')], ['Courage', T('Courage the Cowardly Dog')], ['Ed, Edd n Eddy', 'title:("ed edd")'],
    ['Johnny Bravo', T('Johnny Bravo')], ['Animaniacs', T('Animaniacs')], ['Batman TAS', 'title:("batman the animated series" OR "batman: the animated series")'],
    ['X-Men', 'title:("x-men the animated series" OR "x-men animated")'], ['Ninja Turtles', T('Teenage Mutant Ninja Turtles')],
    ['Pokémon', 'title:(pokemon)'], ['Dragon Ball Z', T('Dragon Ball Z')], ['Sailor Moon', T('Sailor Moon')], ['Digimon', T('Digimon')],
    ['Aqua Teen', T('Aqua Teen')], ['Space Ghost', T('Space Ghost')], ['Twilight Zone', T('Twilight Zone')],
    ['Are You Afraid of the Dark?', T('Are You Afraid of the Dark')], ['Goosebumps', T('Goosebumps')], ['Unsolved Mysteries', T('Unsolved Mysteries')],
    ['Seinfeld', T('Seinfeld')], ['Fresh Prince', T('Fresh Prince')], ['Saved by the Bell', T('Saved by the Bell')],
    ['Star Trek TNG', 'title:("star trek the next generation" OR "star trek tng")'], ['Twin Peaks', T('Twin Peaks')],
    ['Bill Nye', T('Bill Nye')], ['Magic School Bus', T('Magic School Bus')], ['Reading Rainbow', T('Reading Rainbow')],
  ];
  const YT = [   // official full-episode YouTube channels, played as their uploads playlist (UU + channel id)
    ['Garfield & Friends', 'UCBmgiPm4j50Z9zNTsUmb9Xw'], ['Clifford', 'UCqu9w7Mw14mAUQMzcyV3D4A'],
    ['Inspector Gadget', 'UCI-lg_sDdzBtYKVpebqasIA'], ['Power Rangers', 'UCpgxmlXoDtkYzRQ4cJgCT5A'],
    ['Popeye', 'UCqvXAiNyn8pd9SVPclWfJTg'], ['Wild Kratts', 'UCxEmDFo1yUbbxjEb9RjitVA'],
    ['Totally Spies!', 'UCeuCusk31pZdvI8ap69A2DA'], ['Code Lyoko', 'UCn9zTBZVl6lu72s-6fXttZg'],
    ['Mr. Bean', 'UCkAGrHCLFmlK3H2kd6isipg'], ['Fairly OddParents', 'UCA8OH52te7LLg_O9T7lZFEA'],
    ['Ben 10', 'UCoWgc1mqe-bcfb_lem7EyOg'],
  ];
  const COLL = [
    ['Classic TV', 'collection:classic_tv'], ['Old Cartoons', 'collection:classic_cartoons'], ['Sci-Fi & Horror', 'collection:SciFi_Horror'],
    ['Film Noir', 'collection:Film_Noir'], ['Old Films', 'collection:prelinger'],
  ];
  const CHANNELS = [];
  function rebuild() {
    CHANNELS.length = 0; let n = 2;
    SEARCH.forEach(([name, q]) => CHANNELS.push({ n: n++, name, q }));
    YT.forEach(([name, id]) => CHANNELS.push({ n: n++, name, yt: 'UU' + id.slice(2) }));
    COLL.forEach(([name, q]) => CHANNELS.push({ n: n++, name, q }));
    load('yt', []).forEach((c, i) => CHANNELS.push(c.q ? { n: 100 + i, name: c.name, q: c.q, mine: true, key: c.q } : { n: 100 + i, name: c.name, yt: c.list, mine: true, key: c.list }));
  }
  function ytList(link) {
    const m = /[?&]list=([\w-]{10,})/.exec(link); if (m) return m[1];
    const u = /\/channel\/UC([\w-]{22})/.exec(link); if (u) return 'UU' + u[1];
    return null;
  }
  rebuild();
  let ch = Math.max(0, Math.min(load('ch3', 0), CHANNELS.length - 1)), tuned = 0;

  // ---- Internet Archive ----
  const lineups = {}, pending = {};
  // a channel's line-up: its 50 most-downloaded videos, sorted so it stays put; kept for a day
  function lineup(c) {
    if (lineups[c.n]) return Promise.resolve(lineups[c.n]);
    if (pending[c.n]) return pending[c.n];
    const k = 'lu3-' + c.q, cached = load(k, null);
    if (cached && Date.now() - cached.at < 864e5 && cached.items.length) return Promise.resolve(lineups[c.n] = cached.items);
    return pending[c.n] = (async () => {
      try {
        const u = IA + '/advancedsearch.php?q=' + encodeURIComponent('(' + c.q + ') AND mediatype:movies') +
          '&fl[]=identifier&fl[]=title&sort[]=downloads+desc&rows=50&output=json';
        const r = await fetch(u); if (!r.ok) throw new Error('No signal.');
        const items = ((await r.json()).response.docs || []).map(d => ({ id: d.identifier, t: [].concat(d.title || d.identifier)[0] }))
          .sort((a, b) => a.id < b.id ? -1 : 1);
        if (!items.length) throw new Error('Off the air right now.');
        save(k, { at: Date.now(), items });
        return lineups[c.n] = items;
      } finally { delete pending[c.n]; }
    })();
  }
  async function show(id) {
    const r = await fetch(IA + '/metadata/' + encodeURIComponent(id)); if (!r.ok) return null;
    const m = await r.json(), files = (m.files || []).filter(f => /\.mp4$/i.test(f.name));
    const f = files.find(f => /512kb/i.test(f.name)) || files.find(f => /h\.264/i.test(f.format || '')) || files[0];
    if (!f) return null;
    return { url: IA + '/download/' + encodeURIComponent(id) + '/' + f.name.split('/').map(encodeURIComponent).join('/'),
      title: (m.metadata && [].concat(m.metadata.title)[0]) || id, len: parseFloat(f.length) || 0 };
  }
  const slotNow = () => Math.floor(Date.now() / 1000 / SLOT);
  const clean = t => String(t || '').replace(/\.(mp4|avi|mkv|mpg)$/i, '').replace(/[_]+/g, ' ').trim();

  // ---- screen bits ----
  const vid = () => $('#rt-video');
  const setText = (sel, t) => { const el = $(sel); if (el) el.textContent = t; };
  const nowT = {};
  function staticOn(on) { const s = $('#rt-static'); if (s) s.hidden = !on; }
  let bugT, osdT, sound = false;
  function bug(c) { const b = $('#rt-bug'); b.innerHTML = '<b></b><span></span>'; b.children[0].textContent = c.n; b.children[1].textContent = c.name; b.hidden = false; clearTimeout(bugT); bugT = setTimeout(() => { b.hidden = true; }, 3500); }
  function nowPlaying(t) { const c = CHANNELS[ch]; t = clean(t); if (c) nowT[c.n] = t; setText('#rt-title', t); drawGuide(); }
  function needSound(on) { $('#rt-tap').hidden = !on || sound; }
  function osd(show) { const o = $('#rt-osd'); o.hidden = !show; clearTimeout(osdT); if (show) osdT = setTimeout(() => { o.hidden = true; }, 4000); }
  function full(on) {
    $('#rt').classList.toggle('full', on); osd(on);
    if (on) { try { const el = $('#rt-screen'); (el.requestFullscreen || el.webkitRequestFullscreen || (() => {})).call(el); } catch {} }
    else if (document.fullscreenElement) { try { document.exitFullscreen(); } catch {} }
  }

  // ---- YouTube (IFrame API, no controls) ----
  let ytP = null, ytApiP = null, seekFix = false;
  function ytApi() {
    return ytApiP || (ytApiP = new Promise(res => {
      window.onYouTubeIframeAPIReady = res;
      const sc = document.createElement('script'); sc.src = 'https://www.youtube.com/iframe_api'; document.head.appendChild(sc);
    }));
  }
  function ytShow(on) { const f = $('#rt-yt'); if (f) f.style.visibility = on ? 'visible' : 'hidden'; vid().hidden = on; }
  function ytState(e) {
    if (e.data === 1) {
      staticOn(false); const d = ytP.getVideoData(); if (d && d.title) nowPlaying(d.title);
      if (ytP.isMuted() && !sound) needSound(true);
      if (seekFix) { seekFix = false; const dur = ytP.getDuration(), into = Date.now() / 1000 % SLOT; if (dur > 30 && ytP.getCurrentTime() > dur - 10) ytP.seekTo(into % (dur - 10), true); }
    } else if (e.data === 3 || e.data === -1) staticOn(true);
  }
  async function ytTune(c, slotShift, my) {
    await ytApi(); if (my !== tuned) return;
    const idx = (slotNow() + slotShift) % 20, into = Math.floor(Date.now() / 1000 % SLOT);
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
    ch = (i + CHANNELS.length) % CHANNELS.length; save('ch3', ch);
    const c = CHANNELS[ch], my = ++tuned, v = vid();
    setText('#rt-num', c.n); setText('#rt-name', c.name); setText('#rt-title', nowT[c.n] || ''); setText('#rt-msg', '');
    $('#rt-del').hidden = !c.mine; $('#rt-next').hidden = true; bug(c); drawGuide(true);
    staticOn(true); v.pause();
    if (c.yt) { try { await ytTune(c, slotShift, my); } catch { if (my === tuned) setText('#rt-msg', 'No signal.'); } return; }
    if (ytP) { try { ytP.stopVideo(); } catch {} ytShow(false); }
    try {
      const items = await lineup(c), now = Date.now() / 1000;
      for (let k = 0; k < 3; k++) {   // up to 3 shows in case one has no playable video
        const slot = slotNow() + slotShift + k, s = await show(items[slot % items.length].id);
        if (my !== tuned) return;
        if (!s) continue;
        const into = now % SLOT;
        v.muted = !sound; v.src = s.url; v.dataset.shift = String(slotShift + k);
        nowPlaying(s.title);
        v.addEventListener('loadedmetadata', () => { const d = v.duration || s.len; if (d && isFinite(d)) v.currentTime = slotShift ? 0 : into % Math.max(1, d - 5); }, { once: true });
        await v.play().catch(() => {});
        needSound(!sound);
        return;
      }
      throw new Error('Off the air right now.');
    } catch (e) { if (my === tuned) { setText('#rt-title', 'Off the air'); setText('#rt-msg', /fetch|network|load failed/i.test(e.message || '') ? 'No signal.' : (e.message || 'No signal.')); } }
  }
  function upNext() {   // a 90s "Up next" card between shows
    const c = CHANNELS[ch], shift = (+vid().dataset.shift || 0) + 1, items = lineups[c.n];
    const nx = items && items[(slotNow() + shift) % items.length];
    const el = $('#rt-next'); el.innerHTML = '<small>Up next on ' + c.n + '</small><b></b>'; el.lastChild.textContent = nx ? clean(nx.t) : c.name; el.hidden = false;
    setTimeout(() => { if (CHANNELS[ch] === c) tune(ch, shift); }, 3000);
  }

  // ---- the guide grid ----
  const fmt = s => new Date(s * SLOT * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  let io = null, queue = [], busy = 0;
  function want(c) {   // fetch line-ups for rows as they scroll into view, three at a time
    if (c.yt || lineups[c.n] || queue.includes(c)) return;
    queue.push(c); pump();
  }
  function pump() {
    while (busy < 3 && queue.length) { const c = queue.shift(); busy++; lineup(c).catch(() => { lineups[c.n] = []; setTimeout(() => { delete lineups[c.n]; }, 60000); }).finally(() => { busy--; drawGuide(); pump(); }); }
  }
  function cell(c, k) {
    if (c.yt) return k === 0 && nowT[c.n] ? nowT[c.n] : 'Full episodes';
    const items = lineups[c.n];
    if (!items) return '· · ·';
    if (!items.length) return 'Off the air';
    if (k === 0 && nowT[c.n] && CHANNELS[ch] === c) return nowT[c.n];
    return clean(items[(slotNow() + k) % items.length].t);
  }
  let drawT = 0;
  function drawGuide(scroll) {
    const g = $('#rt-chans'); if (!g) return;
    const s = slotNow();
    $('#rt-times').innerHTML = '<span></span>' + [0, 1, 2].map(k => '<span>' + fmt(s + k) + '</span>').join('');
    if (!g.children.length || g.children.length !== CHANNELS.length) {
      g.innerHTML = CHANNELS.map((c, i) => `<button class="rt-row" data-ch="${i}"><b><i></i><span></span></b><span></span><span></span><span></span></button>`).join('');
      if (io) io.disconnect();
      io = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) want(CHANNELS[+e.target.dataset.ch]); }), { root: g, rootMargin: '200px' }) : null;
      [...g.children].forEach(r => io ? io.observe(r) : want(CHANNELS[+r.dataset.ch]));
    }
    [...g.children].forEach((r, i) => {
      const c = CHANNELS[i], b = r.children[0];
      r.setAttribute('aria-current', String(i === ch));
      b.children[0].textContent = c.n; b.children[1].textContent = c.name;
      for (let k = 0; k < 3; k++) r.children[k + 1].textContent = cell(c, k);
    });
    if (scroll) { const r = g.children[ch]; if (r) r.scrollIntoView({ block: 'nearest' }); }
    const promos = CHANNELS.filter(c => lineups[c.n] && lineups[c.n].length).slice(0, 12).map(c => 'CH ' + c.n + ' ' + c.name.toUpperCase() + ': ' + cell(c, 0));
    const tk = $('#rt-tick'), txt = (promos.length ? promos : ['Welcome to Retro TV', 'Tap a channel to tune in', 'Tap the picture for full screen']).join('   ★   ');
    if (tk.dataset.t !== txt) { tk.dataset.t = txt; tk.textContent = txt + '   ★   ' + txt; }
    clearTimeout(drawT); drawT = setTimeout(() => { if (location.hash.startsWith('#/retro')) drawGuide(); }, 60000 - Date.now() % 60000);
    setText('#rt-clock', new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }));
  }

  function init() {
    if (init.done) return; init.done = true;
    const v = vid();
    drawGuide(true);
    $('#rt-add').addEventListener('click', () => { const f = $('#rt-form'); f.hidden = !f.hidden; if (!f.hidden) $('#rt-link').focus(); });
    $('#rt-form').addEventListener('submit', e => {
      e.preventDefault();
      const raw = $('#rt-link').value.trim(), list = ytList(raw), name = $('#rt-cname').value.trim();
      if (!raw) return;
      if (!list && /^https?:/i.test(raw)) { setText('#rt-msg', 'Paste a playlist link (it has "list=" in it), or type a show name.'); return; }
      const all = load('yt', []);
      all.push(list ? { name: name || 'My channel ' + (all.length + 1), list } : { name: name || raw, q: T(raw) });
      save('yt', all);
      $('#rt-form').reset(); $('#rt-form').hidden = true; rebuild(); $('#rt-chans').innerHTML = ''; tune(CHANNELS.length - 1);
    });
    $('#rt-del').addEventListener('click', () => {
      const c = CHANNELS[ch]; if (!c || !c.mine) return;
      save('yt', load('yt', []).filter(x => (x.q || x.list) !== c.key)); rebuild(); $('#rt-chans').innerHTML = ''; tune(0);
    });
    $('#rt-chans').addEventListener('click', e => { const b = e.target.closest('[data-ch]'); if (b) { if (+b.dataset.ch === ch) full(true); else tune(+b.dataset.ch); } });
    document.querySelectorAll('[data-rt]').forEach(b => b.addEventListener('click', e => {
      e.stopPropagation(); const a = b.dataset.rt;
      if (a === 'up') tune(ch + 1); else if (a === 'down') tune(ch - 1); else if (a === 'full') full(true); else if (a === 'guide') full(false);
      if ($('#rt').classList.contains('full')) osd(true);
    }));
    $('#rt-tap').addEventListener('click', e => { e.stopPropagation(); sound = true; needSound(false); v.muted = false; if (!v.hidden && v.src) v.play().catch(() => {}); if (ytP) { ytP.unMute(); ytP.playVideo(); } });
    $('#rt-screen').addEventListener('click', () => { if ($('#rt').classList.contains('full')) osd($('#rt-osd').hidden); else full(true); });
    let y0 = null;   // swipe up/down on the full-screen picture flips channels, like a remote
    $('#rt-screen').addEventListener('touchstart', e => { y0 = e.touches[0].clientY; }, { passive: true });
    $('#rt-screen').addEventListener('touchend', e => { if (y0 == null || !$('#rt').classList.contains('full')) return; const dy = e.changedTouches[0].clientY - y0; y0 = null; if (Math.abs(dy) > 60) tune(ch + (dy < 0 ? 1 : -1)); }, { passive: true });
    v.addEventListener('playing', () => staticOn(false));
    v.addEventListener('waiting', () => staticOn(true));
    v.addEventListener('ended', upNext);
    v.addEventListener('error', () => { if (v.src && !v.hidden) setText('#rt-msg', 'That show wouldn\'t play. Try another channel.'); });
  }
  const onRoute = r => {
    if (r === '/retro') { init(); drawGuide(true); if (!vid().src && !ytP) tune(ch); else if (ytP && CHANNELS[ch].yt) ytP.playVideo(); else if (vid().src) vid().play().catch(() => {}); }
    else if (init.done) { full(false); if (!vid().paused) vid().pause(); if (ytP) try { ytP.pauseVideo(); } catch {} }
  };
  PH.on('route', onRoute);
  onRoute(location.hash.replace(/^#/, '') || '/');   // the first route event may have fired already
})();
