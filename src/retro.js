/* Retro TV (v3.2): a 90s/00s-style cable box inside phosphor.os, in the spirit of Spelunkr.
   Licensed sources only: the Internet Archive's public-domain collections, sorted into themed channels.
   The built-in channels stay public domain. v3.3: Floyd can add his own channels by typing a show name; that
   searches the whole Archive, so what he adds is his call (Floyd, 2026-12-03). We don't preload copyrighted shows.
   Real programming: each channel gets a day's schedule (same on every phone, seeded by the date). Shows start on
   the half hour; the gap until the next show is filled with vintage commercials, like real TV. */
(() => {
  const $ = s => document.querySelector(s);
  const IA = 'https://archive.org';
  const SLOT = 30 * 60;
  const KEY = 'phosphor-os:data:retro-';
  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(KEY + k)); return v == null ? d : v; } catch { return d; } };
  const save = (k, v) => { try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch {} };

  // ---- the line-up: themed channels, all inside public-domain collections ----
  const C = id => 'collection:' + id;
  // public-domain / permitted collections only (classic_tv, ephemera and americana are open uploads, so they're left out)
  const PD = '(' + ['prelinger', 'feature_films', 'silent_films', 'Film_Noir', 'SciFi_Horror', 'universal_newsreels', 'nasa', 'classic_cartoons', 'vintage_cartoons', 'computerchronicles'].map(C).join(' OR ') + ')';
  const IN = sub => PD + ' AND subject:(' + sub + ')';
  const ADS = 'collection:prelinger AND subject:(advertising OR commercials OR advertisements)';
  const DEFS = [
    ['Cartoon Classics', C('classic_cartoons') + ' OR ' + C('vintage_cartoons')], ['Movie Classics', C('feature_films')],
    ['Late Night Horror', C('SciFi_Horror') + ' AND subject:(horror)'], ['Sci-Fi Theater', C('SciFi_Horror') + ' AND subject:("science fiction" OR scifi OR sci-fi)'],
    ['Film Noir', C('Film_Noir')], ['Silent Era', C('silent_films')], ['Newsreels', C('universal_newsreels')],
    ['History', IN('history OR historical OR "world war" OR war')], ['Nature', IN('nature OR animals OR wildlife OR birds OR insects')],
    ['Oceans', IN('ocean OR sea OR marine OR fish')], ['Space', C('nasa')], ['Science', IN('science OR technology OR physics OR chemistry')],
    ['Computer Chronicles', C('computerchronicles')], ['Documentaries', IN('documentary')], ['World War II', IN('"world war II" OR "world war 2" OR wwii')],
    ['Atomic Age', IN('"cold war" OR atomic OR "civil defense" OR nuclear')], ['Westerns', IN('western OR westerns OR cowboy OR cowboys')],
    ['Comedy', IN('comedy OR comedies')], ['Mystery & Crime', IN('mystery OR crime OR detective')], ['Adventure', IN('adventure OR action')],
    ['Drama', IN('drama')], ['Romance', IN('romance')], ['Musicals', IN('musical OR musicals OR music')],
    ['Martial Arts', IN('"martial arts" OR "kung fu" OR karate')], ['Retro Ads', ADS], ['Movie Trailers', IN('trailer OR trailers')],
    ['Social Guidance', IN('"social guidance" OR etiquette OR dating OR manners')], ['Travelogues', IN('travel OR travelogue OR travelogues')],
    ['Cars & Driving', IN('automobiles OR automobile OR cars OR driving')], ['Aviation', IN('aviation OR airplanes OR aircraft OR flight')],
    ['Kids', IN('children OR kids OR "children\'s films"')], ['Animation', IN('animation OR animated OR cartoon OR cartoons')],
    ['Health & Medicine', IN('health OR medicine OR hygiene OR medical')], ['Industry', IN('industry OR industrial OR manufacturing OR factory')],
    ['Sports', IN('sports OR football OR baseball OR boxing')], ['Holidays', IN('christmas OR holiday OR halloween OR thanksgiving')],
    ['Americana', IN('americana OR "small town" OR farming OR agriculture')], ['Late Late Show', C('Film_Noir') + ' OR ' + C('SciFi_Horror') + ' OR ' + C('feature_films')],
  ];
  const CHANNELS = [];
  const T = name => 'title:("' + String(name).replace(/[()":\\]/g, ' ').trim() + '")';
  function rebuild() {
    CHANNELS.length = 0;
    DEFS.forEach(([name, q], i) => CHANNELS.push({ n: i + 2, name, q }));
    load('mine', []).forEach((c, i) => CHANNELS.push({ n: 100 + i, name: c.name, q: c.q, mine: true }));
  }
  rebuild();
  let ch = Math.max(0, Math.min(load('ch5', 0), CHANNELS.length - 1)), tuned = 0;

  // ---- Internet Archive ----
  const secs = r => {   // "00:22:15", "22:15", "22 minutes", "85 min" -> seconds
    r = String([].concat(r || '')[0] || '');
    let m = /(\d+):(\d+):(\d+)/.exec(r); if (m) return +m[1] * 3600 + +m[2] * 60 + +m[3];
    m = /^(\d+):(\d+)$/.exec(r.trim()); if (m) return +m[1] * 60 + +m[2];
    m = /(\d+)\s*(h|hour)/i.exec(r); const h = m ? +m[1] : 0;
    m = /(\d+)\s*m/i.exec(r); if (m || h) return h * 3600 + (m ? +m[1] * 60 : 0);
    return 0;
  };
  const clean = t => String(t || '').replace(/\.(mp4|avi|mkv|mpg|ogv)$/i, '').replace(/_+/g, ' ').trim();
  const lineups = {}, pending = {};
  function lineup(q) {   // up to 150 most-downloaded videos, kept for a day
    if (lineups[q]) return Promise.resolve(lineups[q]);
    if (pending[q]) return pending[q];
    const k = 'lu5-' + q, cached = load(k, null);
    if (cached && Date.now() - cached.at < 864e5 && cached.items.length) return Promise.resolve(lineups[q] = cached.items);
    return pending[q] = (async () => {
      try {
        const u = IA + '/advancedsearch.php?q=' + encodeURIComponent('(' + q + ') AND mediatype:movies') +
          '&fl[]=identifier&fl[]=title&fl[]=runtime&sort[]=downloads+desc&rows=150&output=json';
        const r = await fetch(u); if (!r.ok) throw new Error('No signal.');
        const items = ((await r.json()).response.docs || []).map(d => ({ id: d.identifier, t: clean([].concat(d.title || d.identifier)[0]), d: secs(d.runtime) }))
          .sort((a, b) => a.id < b.id ? -1 : 1);
        if (!items.length) throw new Error('Off the air.');
        save(k, { at: Date.now(), items });
        return lineups[q] = items;
      } finally { delete pending[q]; }
    })();
  }
  const bad = new Set(load('bad', []));
  async function show(id) {
    const r = await fetch(IA + '/metadata/' + encodeURIComponent(id)); if (!r.ok) return null;
    const m = await r.json(), files = (m.files || []).filter(f => /\.mp4$/i.test(f.name));
    const f = files.find(f => /512kb/i.test(f.name)) || files.find(f => /h\.264/i.test(f.format || '')) || files[0];
    if (!f) return null;
    return { url: IA + '/download/' + encodeURIComponent(id) + '/' + f.name.split('/').map(encodeURIComponent).join('/'),
      title: clean((m.metadata && [].concat(m.metadata.title)[0]) || id), len: parseFloat(f.length) || 0 };
  }
  function markBad(id) { bad.add(id); save('bad', [...bad].slice(-300)); }

  // ---- the schedule ----
  const dayStart = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime() / 1000; };
  function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  const hash = s => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261);
  const scheds = {};
  function schedule(c, items) {   // the channel's programmes from midnight to 2 AM tomorrow
    const d0 = dayStart(Date.now()), k = c.q + d0;
    if (scheds[k]) return scheds[k];
    const r = rng(hash(c.q) + d0 / 86400), list = items.filter(i => !bad.has(i.id));
    for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
    const out = []; let t = d0, i = 0;
    while (t < d0 + 26 * 3600 && list.length) {
      const it = list[i++ % list.length], d = it.d || 25 * 60;
      const q = d < 20 * 60 ? 5 * 60 : SLOT;   // shorts line up on 5 minutes, shows on the half hour
      const len = Math.min(4 * 3600, Math.max(q, Math.ceil((d + 30) / q) * q));
      out.push({ s: t, e: t + len, it }); t += len;
    }
    return scheds[k] = out;
  }
  const at = (sch, t) => sch.find(e => t >= e.s && t < e.e);

  // ---- screen bits ----
  const vid = () => $('#rt-video');
  const setText = (sel, t) => { const el = $(sel); if (el) el.textContent = t; };
  function staticOn(on) { const s = $('#rt-static'); if (s) s.hidden = !on; }
  let bugT, osdT, sound = false;
  function bug(c) { const b = $('#rt-bug'); b.innerHTML = '<b></b><span></span>'; b.children[0].textContent = c.n; b.children[1].textContent = c.name; b.hidden = false; clearTimeout(bugT); bugT = setTimeout(() => { b.hidden = true; }, 3500); }
  function needSound(on) { $('#rt-tap').hidden = !on || sound; }
  function osd(show) { const o = $('#rt-osd'); o.hidden = !show; clearTimeout(osdT); if (show) osdT = setTimeout(() => { o.hidden = true; }, 4000); }
  function full(on) {
    $('#rt').classList.toggle('full', on); osd(on);
    if (on) { try { const el = $('#rt-screen'); (el.requestFullscreen || el.webkitRequestFullscreen || (() => {})).call(el); } catch {} }
    else if (document.fullscreenElement) { try { document.exitFullscreen(); } catch {} }
  }
  const hm = t => new Date(t * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

  // ---- playback ----
  // mode: 'show' (the scheduled programme), 'ads' (commercials until the next programme), 'fill' (a dead show was skipped)
  let mode = 'show', cur = null, until = 0, gapT = 0, stallT = 0, stalls = 0;
  async function play(url, from, my) {
    const v = vid(); v.muted = !sound; v.src = url; stalls = 0;
    if (from > 0) v.addEventListener('loadedmetadata', () => { if (isFinite(v.duration) && from < v.duration - 5) v.currentTime = from; }, { once: true });
    await v.play().catch(() => {});
    if (my === tuned) needSound(!sound);
  }
  async function ads(c, my, endAt) {   // commercials until endAt, then back to the schedule
    mode = 'ads'; until = endAt;
    const sch = schedule(c, lineups[c.q] || []), nx = at(sch, endAt + 1);
    setText('#rt-title', nx ? 'Coming up at ' + hm(nx.s) + ': ' + nx.it.t : 'We\'ll be right back');
    clearTimeout(gapT); gapT = setTimeout(() => { if (my === tuned) tune(ch); }, Math.max(1000, (endAt - Date.now() / 1000) * 1000));
    try {
      const pool = (await lineup(ADS)).filter(i => !bad.has(i.id)); if (my !== tuned) return;
      for (let k = 0; k < 4; k++) {
        const it = pool[Math.floor(Math.random() * pool.length)], s = it && await show(it.id);
        if (my !== tuned) return;
        if (s) { cur = it; return play(s.url, 0, my); }
        if (it) markBad(it.id);
      }
    } catch {}
    card(c, nx);   // no commercials: hold an "up next" card until the show starts
  }
  function card(c, nx) {
    const el = $('#rt-next'); el.innerHTML = '<small></small><b></b><em></em>';
    el.children[0].textContent = 'Up next on ' + c.n; el.children[1].textContent = nx ? nx.it.t : c.name; el.children[2].textContent = nx ? hm(nx.s) : '';
    el.hidden = false; staticOn(false);
  }
  async function tune(i, opts = {}) {
    ch = (i + CHANNELS.length) % CHANNELS.length; save('ch5', ch);
    const c = CHANNELS[ch], my = ++tuned, v = vid();
    clearTimeout(gapT); clearTimeout(stallT);
    setText('#rt-num', c.n); setText('#rt-name', c.name); setText('#rt-msg', '');
    $('#rt-next').hidden = true; $('#rt-del').hidden = !c.mine; if (!opts.quiet) bug(c);
    staticOn(true); v.pause(); drawGuide(true);
    try {
      const items = await lineup(c.q); if (my !== tuned) return;
      const sch = schedule(c, items), now = Date.now() / 1000;
      let e = at(sch, now); if (!e) throw new Error('Off the air.');
      const after = at(sch, e.e + 1);
      setText('#rt-msg', after ? 'Next: ' + after.it.t + ' at ' + hm(after.s) : '');
      if (opts.fill) {   // a show wouldn't play: run the next one early, then rejoin the schedule
        for (let k = 1; k < 5; k++) {
          const f = sch[sch.indexOf(e) + k]; if (!f) break;
          const s = !bad.has(f.it.id) && await show(f.it.id); if (my !== tuned) return;
          if (s) { mode = 'fill'; cur = f.it; setText('#rt-title', s.title); return play(s.url, 0, my); }
          markBad(f.it.id);
        }
        return ads(c, my, e.e);
      }
      const s = !bad.has(e.it.id) && await show(e.it.id); if (my !== tuned) return;
      if (!s) { markBad(e.it.id); return tune(ch, { fill: true, quiet: true }); }
      const into = now - e.s, len = s.len || e.it.d || 0;
      if (len && into > len - 5) return ads(c, my, e.e);   // the show is over: commercials until the next one
      mode = 'show'; cur = e.it; setText('#rt-title', s.title);
      return play(s.url, into, my);
    } catch (err) {
      if (my !== tuned) return;
      setText('#rt-title', 'Off the air'); setText('#rt-msg', /fetch|network|load failed|signal/i.test(err.message || '') ? 'No signal. Retrying…' : 'Off the air. Retrying…');
      gapT = setTimeout(() => { if (my === tuned) tune(ch, { quiet: true }); }, 15000);
    }
  }
  function ended() {
    const c = CHANNELS[ch], now = Date.now() / 1000;
    if (mode === 'ads' && now < until - 20) return ads(c, tuned, until);
    if (mode === 'show') { const sch = schedule(c, lineups[c.q] || []), e = at(sch, now); if (e && e.it === cur && now < e.e - 20) return ads(c, tuned, e.e); }
    tune(ch, { quiet: true });
  }
  function dead() {   // the video failed or kept stalling: skip it
    if (cur) markBad(cur.id);
    if (mode === 'ads') return ads(CHANNELS[ch], tuned, until);
    tune(ch, { fill: true, quiet: true });
  }

  // ---- the guide grid ----
  let io = null, queue = [], busy = 0;
  function want(c) { if (lineups[c.q] || queue.includes(c)) return; queue.push(c); pump(); }
  function pump() {
    while (busy < 3 && queue.length) { const c = queue.shift(); busy++; lineup(c.q).catch(() => { lineups[c.q] = []; setTimeout(() => { delete lineups[c.q]; }, 60000); }).finally(() => { busy--; drawGuide(); pump(); }); }
  }
  function cell(c, t, k) {
    const items = lineups[c.q];
    if (!items) return '· · ·';
    if (!items.length) return 'Off the air';
    const e = at(schedule(c, items), t); if (!e) return '';
    return (k > 0 && e.s < t - 60 ? '… ' : '') + e.it.t;
  }
  let drawT = 0;
  function drawGuide(scroll) {
    const g = $('#rt-chans'); if (!g) return;
    const s0 = Math.floor(Date.now() / 1000 / SLOT) * SLOT, cols = [0, 1, 2].map(k => s0 + k * SLOT);
    $('#rt-times').innerHTML = '<span></span>' + cols.map(t => '<span>' + hm(t) + '</span>').join('');
    if (g.children.length !== CHANNELS.length) {
      g.innerHTML = CHANNELS.map((c, i) => `<button class="rt-row" data-ch="${i}"><b><i></i><span></span></b><span></span><span></span><span></span></button>`).join('');
      if (io) io.disconnect();
      io = 'IntersectionObserver' in window ? new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) want(CHANNELS[+e.target.dataset.ch]); }), { root: g, rootMargin: '300px' }) : null;
      [...g.children].forEach(r => io ? io.observe(r) : want(CHANNELS[+r.dataset.ch]));
    }
    [...g.children].forEach((r, i) => {
      const c = CHANNELS[i], b = r.children[0];
      r.setAttribute('aria-current', String(i === ch));
      b.children[0].textContent = c.n; b.children[1].textContent = c.name;
      cols.forEach((t, k) => { r.children[k + 1].textContent = cell(c, k ? t : Date.now() / 1000, k); });
    });
    if (scroll) { const r = g.children[ch]; if (r) r.scrollIntoView({ block: 'nearest' }); }
    const tonight = dayStart(Date.now()) + 20 * 3600, when = Date.now() / 1000 < tonight ? tonight : s0 + 2 * SLOT;
    const promos = CHANNELS.filter(c => lineups[c.q] && lineups[c.q].length).slice(0, 14).map(c => { const e = at(schedule(c, lineups[c.q]), when); return e ? c.name.toUpperCase() + ' AT ' + hm(e.s) + ': ' + e.it.t : ''; }).filter(Boolean);
    const tk = $('#rt-tick'), txt = (promos.length ? ['TONIGHT ON RETRO TV'].concat(promos) : ['Welcome to Retro TV', 'Tap a channel to tune in', 'Tap the picture for full screen']).join('   ★   ');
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
      const name = $('#rt-link').value.trim(); if (!name) return;
      const all = load('mine', []); all.push({ name, q: T(name) }); save('mine', all);
      $('#rt-form').reset(); $('#rt-form').hidden = true; rebuild(); $('#rt-chans').innerHTML = ''; tune(CHANNELS.length - 1);
    });
    $('#rt-del').addEventListener('click', () => {
      const c = CHANNELS[ch]; if (!c || !c.mine) return;
      save('mine', load('mine', []).filter(x => x.q !== c.q)); rebuild(); $('#rt-chans').innerHTML = ''; tune(0);
    });
    $('#rt-chans').addEventListener('click', e => { const b = e.target.closest('[data-ch]'); if (b) { if (+b.dataset.ch === ch) full(true); else tune(+b.dataset.ch); } });
    document.querySelectorAll('[data-rt]').forEach(b => b.addEventListener('click', e => {
      e.stopPropagation(); const a = b.dataset.rt;
      if (a === 'up') tune(ch + 1); else if (a === 'down') tune(ch - 1); else if (a === 'full') full(true); else if (a === 'guide') full(false);
      if ($('#rt').classList.contains('full')) osd(true);
    }));
    $('#rt-tap').addEventListener('click', e => { e.stopPropagation(); sound = true; needSound(false); v.muted = false; if (v.src) v.play().catch(() => {}); });
    $('#rt-screen').addEventListener('click', () => { if ($('#rt').classList.contains('full')) osd($('#rt-osd').hidden); else full(true); });
    let y0 = null;   // swipe up/down on the full-screen picture flips channels, like a remote
    $('#rt-screen').addEventListener('touchstart', e => { y0 = e.touches[0].clientY; }, { passive: true });
    $('#rt-screen').addEventListener('touchend', e => { if (y0 == null || !$('#rt').classList.contains('full')) return; const dy = e.changedTouches[0].clientY - y0; y0 = null; if (Math.abs(dy) > 60) tune(ch + (dy < 0 ? 1 : -1)); }, { passive: true });
    v.addEventListener('playing', () => { staticOn(false); clearTimeout(stallT); });
    v.addEventListener('waiting', () => {   // a stall: static, then reload once, then skip
      staticOn(true); clearTimeout(stallT);
      stallT = setTimeout(() => { if (v.paused && !v.src) return; if (stalls++ < 1) { const t = v.currentTime; v.load(); v.addEventListener('loadedmetadata', () => { v.currentTime = t; }, { once: true }); v.play().catch(() => {}); } else dead(); }, 12000);
    });
    v.addEventListener('ended', ended);
    v.addEventListener('error', () => { if (v.getAttribute('src')) dead(); });
  }
  const onRoute = r => {
    if (r === '/retro') { init(); drawGuide(true); if (!vid().getAttribute('src')) tune(ch); else tune(ch, { quiet: true }); }
    else if (init.done) { full(false); clearTimeout(stallT); if (!vid().paused) vid().pause(); }
  };
  PH.on('route', onRoute);
  onRoute(location.hash.replace(/^#/, '') || '/');   // the first route event may have fired already
})();
