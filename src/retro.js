/* Retro TV (v2.4): channels of old TV inside phosphor.os, from public-domain shows on the Internet Archive.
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
  // v2.5: YouTube channels Floyd adds by pasting a playlist (or /channel/UC…) link from an official full-episode channel
  let yt = [];
  const CHANNELS = [];
  function rebuild() { yt = load('yt', []); CHANNELS.length = 0; BASE.forEach(c => CHANNELS.push(c)); yt.forEach((c, i) => CHANNELS.push({ n: 7 + i, name: c.name, yt: c.list })); }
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
  function ytFrame(src) {
    let f = $('#rt-yt');
    if (!src) { if (f) f.remove(); vid().hidden = false; return; }
    vid().removeAttribute('src'); vid().load(); vid().hidden = true;
    f = document.createElement('iframe'); f.id = 'rt-yt'; f.src = src; f.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
    f.setAttribute('allowfullscreen', ''); $('#rt-screen').appendChild(f);
  }
  function staticOn(on) { const s = $('#rt-static'); if (s) s.hidden = !on; }
  async function tune(i, slotShift = 0) {
    ch = (i + CHANNELS.length) % CHANNELS.length; save('ch', ch);
    const c = CHANNELS[ch], my = ++tuned, v = vid();
    document.querySelectorAll('#rt-chans [data-ch]').forEach(b => b.setAttribute('aria-current', String(+b.dataset.ch === ch)));
    setText('#rt-num', 'CH ' + c.n); setText('#rt-name', c.name); setText('#rt-title', 'Tuning…'); setText('#rt-msg', '');
    staticOn(true); v.pause(); ytFrame(null);
    $('#rt-del').hidden = !c.yt;
    if (c.yt) {   // YouTube: the official player, starting at an episode picked by the clock
      const idx = (Math.floor(Date.now() / 1000 / SLOT) + slotShift) % 10;
      ytFrame('https://www.youtube-nocookie.com/embed/videoseries?list=' + encodeURIComponent(c.yt) + '&index=' + idx + '&autoplay=1&playsinline=1&rel=0');
      setText('#rt-title', 'From YouTube'); setText('#rt-msg', 'Tap play if it doesn\'t start.'); staticOn(false);
      return;
    }
    try {
      const ids = await lineup(c), now = Date.now() / 1000;
      // try up to 3 shows in case one has no playable video
      for (let k = 0; k < 3; k++) {
        const slot = Math.floor(now / SLOT) + slotShift + k, s = await show(ids[slot % ids.length]);
        if (my !== tuned) return;
        if (!s) continue;
        const into = now % SLOT;
        v.src = s.url; v.dataset.shift = String(slotShift + k);
        setText('#rt-title', s.title);
        v.addEventListener('loadedmetadata', () => { const d = v.duration || s.len; if (d && isFinite(d)) v.currentTime = slotShift ? 0 : into % Math.max(1, d - 5); }, { once: true });
        await v.play().catch(() => setText('#rt-msg', 'Tap the picture to play.'));
        return;
      }
      throw new Error('Nothing playable on this channel right now.');
    } catch (e) { if (my === tuned) { setText('#rt-title', 'Off the air'); setText('#rt-msg', /fetch|network|load failed/i.test(e.message || '') ? 'No signal from the Internet Archive.' : (e.message || 'No signal.')); } }
  }

  function drawChans() {
    $('#rt-chans').innerHTML = CHANNELS.map((c, i) => `<button class="ch" data-ch="${i}"><b>${c.n}</b><small></small></button>`).join('');
    document.querySelectorAll('#rt-chans [data-ch]').forEach((b, i) => { b.querySelector('small').textContent = CHANNELS[i].name; });
  }
  function init() {
    if (init.done) return; init.done = true;
    const v = vid();
    drawChans();
    $('#rt-add').addEventListener('click', () => { const f = $('#rt-form'); f.hidden = !f.hidden; if (!f.hidden) $('#rt-link').focus(); });
    $('#rt-form').addEventListener('submit', e => {
      e.preventDefault();
      const list = ytList($('#rt-link').value.trim()), name = $('#rt-cname').value.trim();
      if (!list) { setText('#rt-msg', 'Paste a playlist link (it has "list=" in it). In YouTube, open the channel\'s Full Episodes playlist and tap Share.'); return; }
      const all = load('yt', []); all.push({ name: name || 'YouTube ' + (all.length + 1), list }); save('yt', all);
      $('#rt-form').reset(); $('#rt-form').hidden = true; rebuild(); drawChans(); tune(CHANNELS.length - 1);
    });
    $('#rt-del').addEventListener('click', () => {
      const c = CHANNELS[ch]; if (!c || !c.yt) return;
      save('yt', load('yt', []).filter(x => x.list !== c.yt)); rebuild(); drawChans(); tune(0);
    });
    $('#rt-chans').addEventListener('click', e => { const b = e.target.closest('[data-ch]'); if (b) tune(+b.dataset.ch); });
    $('#rt-up').addEventListener('click', () => tune(ch + 1));
    $('#rt-down').addEventListener('click', () => tune(ch - 1));
    $('#rt-screen').addEventListener('click', () => { if (v.paused) v.play().then(() => setText('#rt-msg', '')).catch(() => {}); else v.pause(); });
    v.addEventListener('playing', () => staticOn(false));
    v.addEventListener('waiting', () => staticOn(true));
    v.addEventListener('ended', () => tune(ch, (+v.dataset.shift || 0) + 1));   // next show on the same channel
    v.addEventListener('error', () => { if (v.src) setText('#rt-msg', 'That show wouldn\'t play. Try another channel.'); });
  }
  const onRoute = r => {
    if (r === '/retro') { init(); if (!vid().src && !$('#rt-yt')) tune(ch); }
    else if (init.done) { if (!vid().paused) vid().pause(); ytFrame(null); }   // leaving the page stops the sound
  };
  PH.on('route', onRoute);
  onRoute(location.hash.replace(/^#/, '') || '/');   // the first route event may have fired already
})();
