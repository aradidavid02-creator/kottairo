/* app.js – a felület: eszköztár, koppintás, billentyűzet, lejátszás, mentés. */
{
const $ = id => document.getElementById(id), K = Kotta, svgNS = 'http://www.w3.org/2000/svg';
let sc, sel = { st: 0, i: -1 }, mode = 'w', cur = { d: 4, dot: false, trip: false, sep: false, acc: null, chord: false }, zoom = 1, fs = false, nativeFs = false, fsAt = 0, view, past = [], future = [], playing = null;
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
const DN = { 1: 'egész', 2: 'fél', 4: 'negyed', 8: 'nyolcad', 16: 'tizenhatod', 32: 'harmincketted' };

// ---------- minta ----------
function sample() {
  const s = K.blank(); s.title = 'Boci, boci tarka'; s.composer = 'magyar népdal (minta)'; s.time = [2, 4]; s.tempo = 96;
  const row = (p, w, c) => p.split(' ').map((x, j) => { const [n, d] = x.split(':'); return { k: [{ s: +n, a: 0 }], d: +d, ly: w.split(' ')[j], ...(c[j] ? { ch: c[j] } : {}) }; });
  s.parts[0] = [...row('28:8 30:8 28:8 30:8 32:4 32:4', 'Bo- ci, bo- ci tar- ka,', { 0: 'C' }), ...row('28:8 30:8 28:8 30:8 32:4 32:4', 'se fü- le, se far- ka,', { 0: 'C' }),
    ...row('35:8 34:8 33:8 32:8 31:4 33:4', 'o- da me- gyünk lak- ni,', { 0: 'C', 4: 'F' }), ...row('32:8 31:8 30:8 29:8 28:4 28:4', 'a- hol te- jet kap- ni.', { 0: 'G7', 4: 'C' })];
  return s;
}
// ---------- állapot ----------
const part = () => sc.parts[sel.st], ev = () => part()[sel.i];
const snap = () => JSON.stringify({ sc, sel });
function change(fn) { stop(); const b = snap(); fn(); if (snap() === b) return; past.push(b); if (past.length > 200) past.shift(); future = []; save(); render(); }
function travel(a, b) { if (!a.length) return; stop(); b.push(snap()); const s = JSON.parse(a.pop()); sc = s.sc; sel = s.sel; save(); render(); }
function save() { const l = store.get('kotta.lib') || {}; l[sc.id] = { ...sc, at: Date.now() }; store.set('kotta.lib', l); store.set('kotta.cur', sc.id); }
function load(s) { stop(); sc = s; sel = { st: 0, i: s.parts[0].length - 1 }; past = []; future = []; save(); render(); $('main').scrollTop = 0; }

// ---------- rajzolás ----------
function render(keep) {
  const box = $('sheet'), cw = box.clientWidth || 360;
  view = K.draw(sc, { W: Math.max(330, cw / zoom / (cw < 600 ? 1 : 1.2)), screen: !fs, sel: !fs && sel.i >= 0 ? sel : null });
  box.replaceChildren(view.svg); box.className = 'mode-' + mode;
  if (mode === 'w' && !fs) caret();
  $('name').textContent = sc.title || 'Névtelen kotta'; $('undo').disabled = !past.length; $('redo').disabled = !future.length;
  panel(); if (!keep) reveal();
}
const el = (t, a) => { const e = document.createElementNS(svgNS, t); for (const k in a) e.setAttribute(k, a[k]); return e; };
function selHit() { const h = view.hits.filter(h => h.st === sel.st && h.i === sel.i); return h[h.length - 1]; }
function caret() {
  const h = selHit(), r = view.rows[h ? h.si : 0]; if (!r) return;
  const x = h ? Math.max(h.x1, h.x0 + 10) + 7 : r.nx - 1, y = r.tops[sel.st];
  view.svg.append(el('path', { d: `M${x} ${y - 9}v58`, stroke: K.SEL, 'stroke-width': 2, 'stroke-linecap': 'round', fill: 'none' }));
}
function reveal() {
  const h = selHit(); if (!h) return;
  const m = $('main'), f = view.svg.getBoundingClientRect().width / view.W, r = view.rows[h.si], a = r.y0 * f, b = r.y1 * f + 10;
  if (h.si === 0 && b < m.clientHeight) { if (m.scrollTop > a) m.scrollTop = 0; }
  else if (b > m.scrollTop + m.clientHeight) m.scrollTop = b - m.clientHeight + 10; else if (a < m.scrollTop) m.scrollTop = a - 10;
}

/* Teljes képernyő: csak a kész kotta, eszközök és kijelölés nélkül. Ahol a böngésző engedi,
   a valódi teljes képernyőt is bekapcsolja; iPhone-on az oldal tölti ki a helyet. */
function setFull(on) {
  if (on === fs) return; stop(); fs = on; fsAt = Date.now(); document.body.classList.toggle('fs', on);
  const b = $('full'), t = on ? 'Kilépés a teljes képernyőből' : 'Teljes képernyő'; b.ariaLabel = b.title = t;
  b.querySelector('path').setAttribute('d', on ? 'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5' : 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5');
  const ios = /iP(hone|od|ad)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  try { if (on && !ios) document.documentElement.requestFullscreen?.()?.catch(() => {}); else if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => {}); } catch {}
  render();
}

// ---------- szerkesztés ----------
/* Az új hang helyén érvényes módosítás: ütemen belüli korábbi jel, különben az előjegyzés */
function place(st, i) { // hányadik ütembe és hova kerül az i. hang
  const { bars, ends } = K.layout(sc); let m = ends[st].m, t = ends[st].pos;
  if (i < sc.parts[st].length) { m = bars.findIndex(b => b[st].some(p => p.i === i)); t = bars[m][st].find(p => p.i === i).t; }
  return { bars, m, t };
}
/* A következő (Beírás), illetve a kijelölt hang (Javítás, Akkord) üteme */
const curM = () => place(sel.st, Math.max(0, mode === 'e' || (cur.chord && ev()?.k) ? sel.i : sel.i + 1)).m;
function altHere(st, i, s) {
  const { bars, m, t } = place(st, i);
  let a = K.keyAlt(sc, s, m);
  (bars[m]?.[st] || []).forEach(p => { if (p.t < t && !p.e.rest) p.e.k.forEach(k => { if (k.s === s) a = k.a; }); });
  return a;
}
const mk = k => { const e = { d: cur.d }; if (cur.dot) e.dot = true; if (cur.trip) e.trip = true; if (cur.sep && cur.d > 4 && k) e.sep = true; if (k) e.k = [k]; else e.rest = true; return e; };
const toNote = (e, k) => { delete e.rest; e.k = [k]; };
function addKey(e, k) { if (e.k.some(q => q.s === k.s && q.a === k.a)) return; e.k.push(k); e.k.sort((a, b) => a.s - b.s || a.a - b.a); }
/* Hang felvétele: beszúrás a kijelölt után, akkord bővítése, vagy a kijelölt átírása */
function enter(k) {
  change(() => {
    const e = ev();
    if (cur.chord && e && !e.rest) addKey(e, k);
    else if (mode === 'e') { if (!e) return; toNote(e, k); }
    else { part().splice(sel.i + 1, 0, mk(k)); sel = { st: sel.st, i: sel.i + 1 }; }
    delete sel.k; cur.acc = null;
  });
  blip(k);
}
function rest() { change(() => { if (mode === 'e') { const e = ev(); if (!e) return; delete e.k; delete e.tie; e.rest = true; } else { part().splice(sel.i + 1, 0, mk()); sel = { st: sel.st, i: sel.i + 1 }; } delete sel.k; }); }
function del() {
  change(() => {
    const e = ev(); if (!e) return;
    if (sel.k != null && e.k?.length > 1) { e.k.splice(sel.k, 1); delete sel.k; return; }
    part().splice(sel.i, 1); sel = { st: sel.st, i: mode === 'e' && sel.i < part().length ? sel.i : sel.i - 1 };
    if (mode === 'e' && sel.i < 0 && part().length) sel.i = 0;
  });
}
function each(fn) { const e = ev(); if (!e || e.rest) return; (sel.k != null && e.k[sel.k] ? [e.k[sel.k]] : e.k).forEach(fn); }
function shift(n) { change(() => { const e = ev(), m = e && place(sel.st, sel.i).m; if (!e || e.rest || e.k.some(k => k.s + n < 7 || k.s + n > 62)) return; each(k => { k.s += n; if (n % 7) k.a = K.keyAlt(sc, k.s, m); }); }); if (ev()?.k) ev().k.forEach(blip); }
function acc(a) { if (mode === 'w') { cur.acc = cur.acc === a ? null : a; panel(); } else { const m = ev() && place(sel.st, sel.i).m; change(() => each(k => { k.a = k.a === a && a !== 0 ? K.keyAlt(sc, k.s, m) : a; })); ev()?.k?.forEach(blip); } }
function dur(o) {
  Object.assign(cur, o); if (cur.d === 32) cur.dot = false;
  if (mode === 'e') change(() => { const e = ev(); if (!e) return; for (const f in o) { if (o[f]) e[f] = o[f]; else delete e[f]; } if (e.d === 32) delete e.dot; });
  panel();
}
/* Külön zászló vagy közös gerenda. Visszakapcsoláskor az egész csoport újra összeér. */
function separate() {
  cur.sep = !cur.sep;
  if (mode === 'e') change(() => {
    const e = ev(); if (!e || e.rest) return; if (cur.sep) { e.sep = true; return; }
    delete e.sep; K.layout(sc).bars.forEach((b, m) => { const ps = b[sel.st]; if (ps.some(p => p.i === sel.i)) K.beamRuns(sc, m, ps, true).forEach(g => { if (g.some(j => ps[j].i === sel.i)) g.forEach(j => delete ps[j].e.sep); }); });
  });
  panel();
}
function flag(f) { change(() => { const e = ev(); if (!e || (f === 'tie' && e.rest)) return; if (e[f]) delete e[f]; else e[f] = true; }); }
function art(a) { change(() => { const e = ev(); if (!e) return; const s = new Set(e.art || []); s.has(a) ? s.delete(a) : s.add(a); if (s.size) e.art = [...s]; else delete e.art; }); }
function go(n) { stop(); sel = { st: sel.st, i: Math.max(mode === 'w' ? -1 : 0, Math.min(part().length - 1, sel.i + n)) }; if (mode === 'e') sync(); render(); ev()?.k?.forEach(blip); }
function sync() { const e = ev(); if (e) { cur.d = e.d; cur.dot = !!e.dot; cur.trip = !!e.trip; cur.sep = !!e.sep; } }
function setMode(m) { mode = m; if (m === 'e') { if (sel.i < 0 && part().length) sel.i = 0; cur.acc = null; sync(); } else cur.sep = false; render(true); }
function repeat(w) { const h = selHit(); if (!h) return; change(() => { const r = sc.rep[h.m] = { ...sc.rep[h.m] }; if (r[w]) delete r[w]; else r[w] = 1; if (!r.s && !r.e) delete sc.rep[h.m]; }); }

// ---------- eszköztár ----------
const G = (parts, w) => { // apró kottajelek a VexFlow betűkészletéből
  const d = document.createElement('div'), R = new Vex.Flow.Renderer(d, Vex.Flow.Renderer.Backends.SVG); R.resize(60, 60); const c = R.getContext();
  parts.forEach(p => Array.isArray(p) ? Vex.Flow.Glyph.renderGlyph(c, p[1], p[2], p[3] || 34, p[0]) : 0);
  const s = d.querySelector('svg'); s.removeAttribute('width'); s.removeAttribute('height'); s.removeAttribute('style'); s.style.cssText = ''; s.setAttribute('fill', 'currentColor'); s.setAttribute('stroke', 'none');
  s.querySelectorAll('*').forEach(e => { e.removeAttribute('fill'); e.removeAttribute('stroke'); });
  parts.forEach(p => typeof p === 'string' && s.append(el('path', { d: p, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6 })));
  s.setAttribute('viewBox', w); return s;
};
const stem = 'M20.4 39V12', noteIcon = d => G([[d === 1 ? 'noteheadWhole' : d === 2 ? 'noteheadHalf' : 'noteheadBlack', 10, 40], ...(d > 1 ? [stem] : []), ...(d > 4 ? [[{ 8: 'flag8thUp', 16: 'flag16thUp', 32: 'flag32ndUp' }[d], 19.7, 12]] : [])], d > 4 ? '6 4 30 44' : '4 4 24 44');
const icon = (path, vb) => { const s = el('svg', { viewBox: vb || '0 0 30 30', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round' }); s.innerHTML = path; return s; };
const B = {}; // gombok
function tool(row, id, label, pic, fn, title) { const b = document.createElement('button'); b.className = 't'; b.id = 't-' + id; b.append(typeof pic === 'string' ? pic : pic); b.title = title || label; b.setAttribute('aria-label', label); b.onclick = fn; B[id] = b; row.append(b); return b; }
const gap = r => { const g = document.createElement('span'); g.className = 'gap'; r.append(g); };
function build() {
  const a = $('r1'), b = $('r2'), seg = document.createElement('div'); seg.className = 'seg'; a.append(seg);
  for (const [m, t] of [['w', 'Beírás'], ['e', 'Javítás']]) { const x = document.createElement('button'); x.textContent = t; x.id = 'm-' + m; x.onclick = () => setMode(m); B['m' + m] = x; seg.append(x); }
  gap(a);
  [1, 2, 4, 8, 16, 32].forEach((d, i) => tool(a, 'd' + d, DN[d] + ' hang', noteIcon(d), () => dur({ d }), `${DN[d]} (${i + 1})`));
  tool(a, 'dot', 'Pontozott', icon('<circle cx="11" cy="17" r="5" fill="currentColor"/><circle cx="23" cy="17" r="2" fill="currentColor"/>'), () => dur({ dot: !cur.dot }), 'Pontozott (.)');
  tool(a, 'trip', 'Triola', icon('<path d="M4 20v-6h6M20 14h6v6"/><text x="15" y="20" text-anchor="middle" font-size="15" font-style="italic" font-family="Georgia,serif" fill="currentColor" stroke="none">3</text>'), () => dur({ trip: !cur.trip }));
  const sp = document.createElement('span'); sp.style.cssText = 'display:flex;gap:6px;align-items:center'; sp.append('Külön', G([['noteheadBlack', 6, 40], 'M16.4 39V12', ['flag8thUp', 15.7, 12], ['noteheadBlack', 30, 40], 'M40.4 39V12', ['flag8thUp', 39.7, 12]], '2 4 50 44'));
  tool(a, 'sep', 'Külön, összevonás nélkül', sp, separate, 'A nyolcadok és rövidebb hangok ne legyenek összevonva (K)');
  tool(a, 'rest', 'Szünet', 'Szünet', rest, 'Szünet a kiválasztott értékkel (0)');
  gap(a);
  tool(a, 'a1', 'Kereszt', G([['accidentalSharp', 10, 24]], '4 2 24 44'), () => acc(1), 'Kereszt (+)');
  tool(a, 'a-1', 'Bé', G([['accidentalFlat', 10, 28]], '4 2 24 44'), () => acc(-1), 'Bé (−)');
  tool(a, 'a0', 'Feloldójel', G([['accidentalNatural', 10, 24]], '4 2 24 44'), () => acc(0), 'Feloldójel (=)');
  gap(a);
  tool(a, 'chord', 'Akkord', 'Akkord', () => { cur.chord = !cur.chord; panel(); }, 'A következő hangok a kijelölthöz adódnak (Shift + hang)');
  tool(a, 'del', 'Törlés', 'Törlés', del, 'Törlés (Backspace)');
  gap(a); tool(a, 'chg', 'Ütem- és hangnemváltás', 'Ütem / hangnem', openChange, 'Ütemmutató vagy hangnem váltása a darab közben');
  tool(b, 'prev', 'Előző hang', icon('<path d="M19 6l-9 9 9 9"/>'), () => go(-1), 'Előző (←)');
  tool(b, 'next', 'Következő hang', icon('<path d="M11 6l9 9-9 9"/>'), () => go(1), 'Következő (→)');
  tool(b, 'up', 'Feljebb', icon('<path d="M15 24V6M8 13l7-7 7 7"/>'), () => shift(1), 'Egy fokkal feljebb (↑)');
  tool(b, 'down', 'Lejjebb', icon('<path d="M15 6v18M8 17l7 7 7-7"/>'), () => shift(-1), 'Egy fokkal lejjebb (↓)');
  gap(b);
  const f = (id, lab, inner) => { const l = document.createElement('label'); l.className = 'f'; l.append(lab, inner); inner.id = id; b.append(l); return inner; };
  const inp = ph => { const i = document.createElement('input'); i.placeholder = ph; i.autocomplete = 'off'; i.autocapitalize = 'off'; i.spellcheck = false; return i; };
  f('ly', 'Dalszöveg', inp('szó-tag')); f('ch', 'Akkordjel', inp('Am'));
  gap(b);
  const dy = f('dy', 'Hangerő', document.createElement('select')); ['', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'sf'].forEach(v => dy.add(new Option(v || '–', v)));
  dy.onchange = () => change(() => { const e = ev(); if (!e) return; if (dy.value) e.dyn = dy.value; else delete e.dyn; });
  gap(b);
  tool(b, 'tie', 'Átkötés', 'Átkötés', () => flag('tie'), 'Átkötés a következő, azonos hanghoz (T)');
  tool(b, 'slur', 'Kötőív', 'Kötőív', () => flag('slur'), 'Kötőív a következő hanghoz; több hangon folytatható (L)');
  [['a.', 'Staccato', 'articStaccatoAbove'], ['a-', 'Tenuto', 'articTenutoAbove'], ['a>', 'Hangsúly', 'articAccentAbove'], ['a^', 'Marcato', 'articMarcatoAbove'], ['a@a', 'Korona', 'fermataAbove']]
    .forEach(([c, t, g]) => tool(b, c, t, icon({ 'a.': '<circle cx="15" cy="15" r="3" fill="currentColor"/>', 'a-': '<path d="M7 15h16"/>', 'a>': '<path d="M6 9l18 6-18 6"/>', 'a^': '<path d="M9 23l6-16 6 16"/>', 'a@a': '<path d="M4 21a11 11 0 0 1 22 0"/><circle cx="15" cy="19" r="2" fill="currentColor"/>' }[c]), () => art(c)));
  gap(b);
  tool(b, 'rs', 'Ismétlés eleje', icon('<path d="M8 5v20" stroke-width="4"/><path d="M14 5v20"/><circle cx="20" cy="12" r="1.6" fill="currentColor"/><circle cx="20" cy="18" r="1.6" fill="currentColor"/>'), () => repeat('s'), 'Ismétlés eleje a kijelölt hang üteménél');
  tool(b, 're', 'Ismétlés vége', icon('<path d="M22 5v20" stroke-width="4"/><path d="M16 5v20"/><circle cx="10" cy="12" r="1.6" fill="currentColor"/><circle cx="10" cy="18" r="1.6" fill="currentColor"/>'), () => repeat('e'), 'Ismétlés vége a kijelölt hang üteménél');

  const commit = (id, f, v) => change(() => { const e = ev(); if (!e) return; if (v) e[f] = v; else delete e[f]; });
  const hop = () => { let i = sel.i + 1; while (i < part().length && part()[i].rest) i++; if (i < part().length) { sel = { st: sel.st, i }; render(); $('ly').select(); return true; } };
  $('ly').oninput = e => { // szóköz vagy kötőjel: ugrás a következő hangra
    const v = e.target.value;
    if (/[ -]$/.test(v) && v.trim()) { commit('ly', 'ly', v.trim()); hop(); } else commit('ly', 'ly', v.trim());
  };
  $('ch').oninput = e => commit('ch', 'ch', e.target.value.trim());
  for (const i of ['ly', 'ch']) $(i).onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') { if (i === 'ly') hop() || e.target.blur(); else e.target.blur(); } if (e.key === 'Escape') e.target.blur(); };

  const kb = $('keys'), bl = [1, 3, 6, 8, 10]; let w = 0;
  for (let n = 36; n <= 96; n++) {
    const k = document.createElement('button'), black = bl.includes(n % 12); k.className = black ? 'k' : 'w' + (n % 12 ? '' : ' c'); k.dataset.n = n;
    k.setAttribute('aria-label', K.name(K.spell({ key: 0 }, n)));
    if (black) k.style.left = w * 38 - 12.5 + 'px'; else { w++; k.textContent = n % 12 ? 'C D EF G A H'[n % 12] : K.name({ s: Math.floor(n / 12 - 1) * 7, a: 0 }); }
    k.onclick = e => { const p = K.spell(sc, n, curM()); if (e.shiftKey) { const c = cur.chord; cur.chord = true; enter(p); cur.chord = c; panel(); } else enter(p); };
    kb.append(k);
  }
}
function panel() {
  const on = (id, v) => B[id].setAttribute('aria-pressed', !!v), e = ev(), h = sel.i >= 0 && view ? selHit() : null;
  on('mw', mode === 'w'); on('me', mode === 'e');
  [1, 2, 4, 8, 16, 32].forEach(d => on('d' + d, cur.d === d)); on('dot', cur.dot); on('trip', cur.trip); on('sep', cur.sep && cur.d > 4); B.sep.disabled = cur.d < 8 || (mode === 'e' && (!e || !!e.rest)); on('chord', cur.chord); B.dot.disabled = cur.d === 32;
  const one = mode === 'e' && e && !e.rest ? (e.k[sel.k] || (e.k.length === 1 ? e.k[0] : null)) : null;
  [1, -1, 0].forEach(a => on('a' + a, mode === 'w' ? cur.acc === a : one && one.a === a && (a || K.keyAlt(sc, one.s, h?.m))));
  on('tie', e?.tie); on('slur', e?.slur); ['a.', 'a-', 'a>', 'a^', 'a@a'].forEach(a => { on(a, e?.art?.includes(a)); B[a].disabled = !e; });
  B.tie.disabled = !e || e.rest; B.slur.disabled = B.del.disabled = !e; B.up.disabled = B.down.disabled = !e || e.rest; B.rs.disabled = B.re.disabled = !h; B.rest.disabled = mode === 'e' && !e;
  on('rs', h && sc.rep[h.m]?.s); on('re', h && sc.rep[h.m]?.e);
  for (const [i, f] of [['ly', 'ly'], ['ch', 'ch'], ['dy', 'dyn']]) { const x = $(i); x.disabled = !e; const v = e?.[f] || ''; if (x.value.trim() !== v) x.value = v; }
  const what = e && (e.rest ? DN[e.d] + ' szünet' : e.k.map(K.name).join(' + ') + ', ' + DN[e.d]);
  const hint = $('hint').firstElementChild; hint.replaceChildren(); const b = document.createElement('b');
  if (mode === 'w') {
    b.textContent = (cur.sep && cur.d > 4 ? 'külön ' : '') + (cur.dot ? 'pontozott ' : '') + DN[cur.d] + (cur.trip ? ' triola' : '');
    hint.append(cur.chord && e && !e.rest ? 'Akkord: a következő hang ehhez adódik: ' + what : ''); if (!(cur.chord && e && !e.rest)) hint.append(b, ' – koppints a kottára vagy a zongorára');
  } else if (e) { b.textContent = what; hint.append('Kijelölve: ', b, '. Húzd, vagy válassz új értéket.'); } else hint.append('Koppints egy hangra a javításhoz.');
}

// ---------- koppintás és húzás a kottán ----------
const pt = e => { const r = view.svg.getBoundingClientRect(), f = view.W / r.width; return { x: (e.clientX - r.left) * f, y: (e.clientY - r.top) * f }; };
function where(p) {
  let best = null;
  view.rows.forEach(r => r.tops.forEach((t, st) => { const d = Math.max(0, t - p.y, p.y - t - 40); if (d < 48 && (!best || d < best.d)) best = { r, st, t, d }; }));
  if (!best || p.x < best.r.x0 - 10) return null;
  const s = Math.max(7, Math.min(62, K.CLEF[sc.clefs[best.st]].b + Math.round((best.t + 40 - p.y) / 5)));
  return { ...best, s, m: (best.r.bars.filter(b => b.x <= p.x).pop() || best.r.bars[0]).m };
}
function hitAt(p, w) {
  const near = view.hits.filter(h => h.si === w.r.si && h.st === w.st && p.x > h.x0 - 7 && p.x < h.x1 + 7); if (!near.length) return null;
  let b = null; near.forEach(h => (h.ks.length ? h.ys : [w.t + 20]).forEach((y, k) => { const d = Math.abs(p.y - y); if (!b || d < b.d) b = { h, k, d }; }));
  return b;
}
function insertIndex(p, w) {
  const row = view.hits.filter(h => h.st === w.st && h.si === w.r.si && h.first && h.x0 + 5 > p.x);
  if (row.length) return Math.min(...row.map(h => h.i));
  const upto = view.hits.filter(h => h.st === w.st && h.si <= w.r.si); return upto.length ? Math.max(...upto.map(h => h.i)) + 1 : 0;
}
let down = null, ghost = null;
function showGhost(x, w) {
  ghost?.remove(); if (!w || playing) return; ghost = el('g', { fill: K.SEL, opacity: .55, 'pointer-events': 'none' }); const y = w.t + 40 - (w.s - K.CLEF[sc.clefs[w.st]].b) * 5;
  ghost.append(el('ellipse', { cx: x, cy: y, rx: 6.4, ry: 4.4, transform: `rotate(-20 ${x} ${y})` }));
  for (let l = w.t - 10; l >= y - 1; l -= 10) ghost.append(el('rect', { x: x - 10, y: l - .5, width: 20, height: 1 }));
  for (let l = w.t + 50; l <= y + 1; l += 10) ghost.append(el('rect', { x: x - 10, y: l - .5, width: 20, height: 1 }));
  const t = el('text', { x: x + 11, y: y - 8, 'font-size': 13, 'font-weight': 600, 'font-family': 'system-ui,sans-serif' }); t.textContent = K.name({ s: w.s, a: cur.acc ?? K.keyAlt(sc, w.s, w.m) }); ghost.append(t); view.svg.append(ghost);
}
function wire() {
  const box = $('sheet');
  const isHead = e => { const p = pt(e), w = where(p), h = w && hitAt(p, w); return h && h.d < 9 && h.h.ks.length ? { ...h, w } : null; };
  // hangfejről induló húzásnál ne görgessen az oldal
  box.addEventListener('touchstart', e => { if (e.touches.length === 1 && view && !fs && isHead(e.touches[0])) e.preventDefault(); }, { passive: false });
  box.onpointerdown = e => { if (!view || fs || e.button) return; if (e.target.classList?.contains('cim')) { down = null; return; } if (document.activeElement?.matches('input')) document.activeElement.blur(); down = { x: e.clientX, y: e.clientY, head: isHead(e), moved: false, id: e.pointerId }; };
  box.onpointermove = e => {
    if (!view || fs) return;
    if (!down) { if (e.pointerType === 'mouse' && mode === 'w') { const p = pt(e), w = where(p); showGhost(p.x, w && !hitAt(p, w) ? w : null); } return; }
    if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6 && !down.moved) { down.moved = true; if (down.head) try { box.setPointerCapture(down.id); } catch {} }
    if (down.moved && down.head) { const b = down.head, y = pt(e).y, s = Math.max(7, Math.min(62, K.CLEF[sc.clefs[b.w.st]].b + Math.round((b.w.t + 40 - y) / 5))); down.s = s; showGhost((b.h.x0 + b.h.x1) / 2, { ...b.w, s }); }
  };
  box.onpointerleave = () => { if (!down) { ghost?.remove(); ghost = null; } };
  box.onpointercancel = () => { down = null; ghost?.remove(); };
  box.onpointerup = e => {
    if (fs) return;
    if (!down) { if (e.target.classList?.contains('cim')) openSetup(); return; }
    const d = down; down = null; ghost?.remove();
    if (d.moved && d.head) {
      if (d.s == null) return; const { h, k } = d.head, e2 = sc.parts[h.st][h.i], old = e2.k[k];
      if (old.s === d.s) return; const n = { s: d.s, a: K.keyAlt(sc, d.s, h.m) };
      change(() => { sel = { st: h.st, i: h.i }; e2.k.splice(k, 1); addKey(e2, n); }); if (mode === 'e') { sync(); panel(); } blip(n); return;
    }
    if (d.moved && e.pointerType !== 'mouse') return;
    const p = pt(e), w = where(p); if (!w) return;
    const h = hitAt(p, w);
    if (h && !(cur.chord && h.d > 3 && h.h.ks.length)) { stop();
      if (mode === 'w' && !h.h.ks.length && Math.abs(p.x - h.h.x0) < 14) { change(() => { const x = sc.parts[w.st][h.h.i]; toNote(x, { s: w.s, a: cur.acc ?? K.keyAlt(sc, w.s, h.h.m) }); sel = { st: w.st, i: h.h.i }; cur.acc = null; }); return blip(ev().k[0]); }
      sel = { st: w.st, i: h.h.i }; if (h.h.ks.length > 1 && h.d < 6) sel.k = h.k; if (mode === 'e') sync(); render(true); ev().k?.forEach(blip); return;
    }
    if (h) { sel = { st: w.st, i: h.h.i }; return enter({ s: w.s, a: cur.acc ?? K.keyAlt(sc, w.s, h.h.m) }); }
    if (mode === 'e') return;
    const i = insertIndex(p, w), a = cur.acc ?? altHere(w.st, i, w.s);
    if (cur.chord) cur.chord = false;
    sel = { st: w.st, i: i - 1 }; enter({ s: w.s, a });
  };
  addEventListener('keydown', e => {
    if (document.querySelector('dialog[open]') || /INPUT|SELECT/.test(e.target.tagName)) return;
    if (fs) { if (e.key === 'Escape') setFull(false); else if (e.key === ' ' && e.target.tagName !== 'BUTTON') { e.preventDefault(); toggle(); } return; }
    const c = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey; let hit = true;
    if (mod && c === 'z') e.shiftKey ? travel(future, past) : travel(past, future); else if (mod && c === 'y') travel(future, past);
    else if (mod && c === 's') openExport(); else if (mod && e.key === 'ArrowUp') shift(7); else if (mod && e.key === 'ArrowDown') shift(-7);
    else if (mod || e.altKey) hit = false;
    else if (/^[1-6]$/.test(c)) dur({ d: 2 ** (c - 1) });
    else if (/^[a-h]$/.test(c)) {
      const l = 'cdefgah'.indexOf(c === 'b' ? 'h' : c), add = e.shiftKey || cur.chord, ks = ev()?.k, r = (add ? ks?.[ks.length - 1] : ks?.[0])?.s ?? K.CLEF[sc.clefs[sel.st]].b + 3; let s = Math.floor(r / 7) * 7 + l; if (add) { if (s <= r) s += 7; } else { if (s - r > 3) s -= 7; if (r - s > 3) s += 7; }
      const o = cur.chord; if (add) cur.chord = true; enter({ s, a: cur.acc ?? (mode === 'w' && !cur.chord ? altHere(sel.st, sel.i + 1, s) : K.keyAlt(sc, s, curM())) }); cur.chord = o; panel();
    }
    else if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowUp') shift(1); else if (e.key === 'ArrowDown') shift(-1);
    else if (c === 'backspace' || c === 'delete') del(); else if (c === '0' || c === 'r') rest(); else if (c === '.' || c === ',') { if (cur.d < 32) dur({ dot: !cur.dot }); }
    else if (c === 't') flag('tie'); else if (c === 'l') flag('slur'); else if (c === 'k') { if (!B.sep.disabled) separate(); } else if (c === '+' || c === '#') acc(1); else if (c === '-') acc(-1); else if (c === '=') acc(0);
    else if (c === ' ' && e.target.tagName !== 'BUTTON') toggle(); else if (c === 'escape') { cur.chord = false; cur.acc = null; setMode(mode === 'w' ? 'e' : 'w'); } else hit = false;
    if (hit) e.preventDefault();
  });
}

// ---------- hang ----------
let ac, master;
let recording = null; // felvétel alatt a telefon hangkezelése nem válthat csak-lejátszásra
function audio() { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state !== 'running') ac.resume(); try { if (navigator.audioSession && !recording) navigator.audioSession.type = 'playback'; } catch {} if (!master) { master = ac.createDynamicsCompressor(); master.connect(ac.destination); } return ac; }
function tone(n, t, len, v, dest) {
  const f = 440 * 2 ** ((n - 69) / 12), g = ac.createGain(), lp = ac.createBiquadFilter(), a = v / 127 * .32, end = t + Math.max(.08, len); lp.type = 'lowpass'; lp.frequency.setValueAtTime(Math.min(9000, f * 7), t); lp.frequency.exponentialRampToValueAtTime(Math.min(3000, f * 2.5), t + .7);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + .006); g.gain.setTargetAtTime(a * .28, t + .01, .35); g.gain.setTargetAtTime(0, end, .06); lp.connect(g); g.connect(dest);
  [['triangle', 1, 1], ['sine', 2, .35], ['sine', 3, .12]].forEach(([y, m, q]) => { const o = ac.createOscillator(), h = ac.createGain(); o.type = y; o.frequency.value = f * m; h.gain.value = q; o.connect(h); h.connect(lp); o.start(t); o.stop(end + .4); });
}
function blip(k) { if (playing) return; try { audio(); const n = K.midi(k); tone(n, ac.currentTime + .01, .35, 80, master); const b = document.querySelector(`#keys [data-n="${n}"]`); b?.classList.add('on'); setTimeout(() => b?.classList.remove('on'), 220); } catch {} }
function toggle() {
  if (playing) return stop();
  const P = K.perform(sc); if (!P.notes.length) return;
  audio(); const spt = 60 / (sc.tempo || 100) / K.Q; let from = 0;
  if (mode === 'e' && sel.i > 0) from = P.marks.find(m => m.st === sel.st && m.i === sel.i)?.t || 0;
  const bus = ac.createGain(); bus.connect(master); const t0 = ac.currentTime + .1 - from * spt; let i = P.notes.findIndex(n => n.t >= from - .5), j = P.marks.findIndex(m => m.t >= from - .5);
  const bar = el('rect', { width: 14, rx: 3, fill: K.SEL, opacity: .22, 'pointer-events': 'none' }); view.svg.append(bar); let raf;
  const tick = () => { const now = ac.currentTime; while (i >= 0 && i < P.notes.length && t0 + P.notes[i].t * spt < now + .6) { const n = P.notes[i++]; tone(n.n, Math.max(now, t0 + n.t * spt), n.len * spt * (n.short ? .5 : .95), n.v, bus); } if (now > t0 + P.end * spt + .3) stop(); };
  const follow = () => {
    const now = (ac.currentTime - t0) / spt; let m; while (j < P.marks.length && P.marks[j].t <= now) m = P.marks[j++];
    const h = m && view.hits.find(h => h.st === m.st && h.i === m.i && h.m === m.m && h.t === m.pt);
    if (h) { const r = view.rows[h.si]; bar.setAttribute('x', h.x0 - 1.5); bar.setAttribute('y', r.tops[0] - 10); bar.setAttribute('height', r.tops[r.tops.length - 1] - r.tops[0] + 60); const f = view.svg.getBoundingClientRect().width / view.W, M = $('main'), a = r.y0 * f, b = r.y1 * f; if (b > M.scrollTop + M.clientHeight || a < M.scrollTop) M.scrollTop = h.si ? a - 10 : 0; }
    if (playing) raf = requestAnimationFrame(follow);
  };
  playing = { end() { clearInterval(iv); cancelAnimationFrame(raf); bus.disconnect(); bar.remove(); } };
  const iv = setInterval(tick, 120); ui(true); tick(); follow();
}
const ui = p => { $('play').querySelector('path').setAttribute('d', p ? 'M3 3h10v10H3z' : 'M3 2l11 6-11 6z'); $('play').ariaLabel = p ? 'Állj' : 'Lejátszás'; $('play').querySelector('span').textContent = p ? 'Állj' : 'Lejátszás'; };
function stop() { if (!playing) return; const p = playing; playing = null; p.end(); ui(false); }

// ---------- párbeszédablakok ----------
function openSetup() {
  stop(); $('sTitle').value = sc.title; $('sComp').value = sc.composer; $('sClefs').value = sc.clefs.join(','); $('sKey').value = sc.key; $('sTempo').value = sc.tempo; $('sPick').value = sc.pickup;
  const t = sc.time.join('/'); if (![...$('sTime').options].some(o => o.value === t)) $('sTime').add(new Option(t, t)); $('sTime').value = t; $('dSet').showModal();
}
function applySetup() {
  change(() => {
    sc.title = $('sTitle').value.trim(); sc.composer = $('sComp').value.trim(); sc.clefs = $('sClefs').value.split(','); sc.key = +$('sKey').value; sc.time = $('sTime').value.split('/').map(Number); sc.pickup = +$('sPick').value; if (sc.pickup >= K.full(sc)) sc.pickup = 0;
    sc.tempo = Math.max(20, Math.min(300, Math.round(+$('sTempo').value) || 100)); if (sel.st >= sc.clefs.length) sel = { st: 0, i: sc.parts[0].length - 1 };
  });
}
/* Ütem- és hangnemváltás egy megadott ütemtől. A kiírt sorszám felütésnél eggyel eltolódik. */
const KN = { 0: 'C-dúr / a-moll', 1: 'G-dúr / e-moll', 2: 'D-dúr / h-moll', 3: 'A-dúr / fisz-moll', 4: 'E-dúr / cisz-moll', 5: 'H-dúr / gisz-moll', 6: 'Fisz-dúr / disz-moll', 7: 'Cisz-dúr / aisz-moll', '-1': 'F-dúr / d-moll', '-2': 'B-dúr / g-moll', '-3': 'Esz-dúr / c-moll', '-4': 'Asz-dúr / f-moll', '-5': 'Desz-dúr / b-moll', '-6': 'Gesz-dúr / esz-moll', '-7': 'Cesz-dúr / asz-moll' };
const TIMES = ['2/4', '3/4', '4/4', '5/4', '6/4', '2/2', '3/8', '5/8', '6/8', '7/8', '9/8', '12/8'];
const off = () => K.cap(sc, 0) < K.full(sc) ? 0 : 1;
function openChange() { stop(); fillChange(Math.max(1, sel.i < 0 ? 1 : curM())); $('dChg').showModal(); }
const chgM = () => Math.max(1, Math.min(999, (Math.round(+$('cBar').value) || 0) - off()));
function fillChange(m = chgM()) {
  $('cBar').min = 1 + off(); $('cBar').value = m + off(); const c = sc.chg?.[m] || {}, t = c.time?.join('/') || '';
  if (t && !TIMES.includes(t) && ![...$('cTime').options].some(o => o.value === t)) $('cTime').add(new Option(t, t));
  $('cTime').options[0].textContent = `Marad (${K.timeAt(sc, m - 1).join('/')})`; $('cKey').options[0].textContent = `Marad (${KN[K.keyAt(sc, m - 1)]})`;
  $('cTime').value = t; $('cKey').value = c.key ?? ''; $('cDel').hidden = !sc.chg?.[m];
  const l = $('cList'), ks = Object.keys(sc.chg || {}).map(Number).sort((a, b) => a - b); l.replaceChildren();
  ks.forEach(q => { const b = document.createElement('button'), x = sc.chg[q]; b.type = 'button'; b.className = 's'; b.textContent = `${q + off()}. ütem: ` + [x.time?.join('/'), x.key != null && KN[x.key]].filter(Boolean).join(', '); b.onclick = () => fillChange(q); l.append(b); });
  $('cHave').hidden = !ks.length;
}
function putChange(t, k) {
  const m = chgM();
  change(() => { sc.chg = { ...sc.chg }; const c = {}; if (t) c.time = t.split('/').map(Number); if (k !== '') c.key = +k; if (t || k !== '') sc.chg[m] = c; else delete sc.chg[m]; });
}
/* Tömörítetlen ZIP – a böngészős mentés a .musicxml és .mid kiterjesztést önállóan nem engedi */
function zip(files) {
  const T = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ n >>> 1 : n >>> 1; return n >>> 0; }), crc = b => { let c = ~0; for (const x of b) c = T[(c ^ x) & 255] ^ c >>> 8; return ~c >>> 0; };
  const u = (n, l) => Array.from({ length: l }, (_, i) => n >>> 8 * i & 255), out = [], dir = []; let at = 0, dl = 0, enc = new TextEncoder();
  for (const [name, data] of files) { const n = enc.encode(name), d = typeof data === 'string' ? enc.encode(data) : data, c = [...u(20, 2), ...u(2048, 2), 0, 0, 0, 0, 33, 90, ...u(crc(d), 4), ...u(d.length, 4), ...u(d.length, 4), ...u(n.length, 2), 0, 0]; const h = new Uint8Array([80, 75, 3, 4, ...c, ...n]), e = new Uint8Array([80, 75, 1, 2, 20, 0, ...c, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...u(at, 4), ...n]); out.push(h, d); dir.push(e); at += h.length + d.length; dl += e.length; }
  return new Blob([...out, ...dir, new Uint8Array([80, 75, 5, 6, 0, 0, 0, 0, ...u(files.length, 2), ...u(files.length, 2), ...u(dl, 4), ...u(at, 4), 0, 0])], { type: 'application/zip' });
}
const fname = () => (sc.title || 'kotta').replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'kotta';
const FMT = [
  ['PNG', 'Kép az egész kottáról. Üzenetbe, dokumentumba.', '.png', () => K.toPNG(sc)],
  ['PDF', 'A4-es oldalak, nyomtatáshoz.', '.pdf', () => K.toPDF(sc)],
  ['SVG', 'Vektoros kép, minőségvesztés nélkül nagyítható.', '.svg', () => K.toSVG(sc)],
  ['MusicXML', 'MusicXML és MIDI egy ZIP-ben: MuseScore, Sibelius, Finale és zeneprogramok.', '.zip', () => zip([[fname() + '.musicxml', K.toMusicXML(sc)], [fname() + '.mid', K.toMidi(sc)]])],
  ['Kottafájl', 'Szerkeszthető mentés, amelyet itt újra megnyithatsz.', '.json', () => JSON.stringify(sc)]];
let dl = null; const hosted = !!window.claude?.use;
if (hosted) window.claude.use('downloads').then(d => (dl = d)).catch(() => {});
async function deliver(filename, data) { // Claude-ban a beépített mentés, önálló alkalmazásként sima letöltés
  if (hosted) { dl = dl || await Promise.race([window.claude.use('downloads'), new Promise(r => setTimeout(r, 8000, null))]); if (!dl) throw { code: 'unavailable' }; return dl.save({ filename, data }); }
  const blob = data instanceof Blob ? data : new Blob([data]);
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare) {
    const type = { png: 'image/png', pdf: 'application/pdf', svg: 'image/svg+xml', zip: 'application/zip', json: 'application/json' }[filename.split('.').pop()], file = new File([blob], filename, { type });
    if (navigator.canShare({ files: [file] })) {
      try { return await navigator.share({ files: [file] }); }
      catch (e) { if (e.name === 'AbortError') throw { code: 'declined' }; if (e.name === 'NotAllowedError') throw { code: 'tap', file }; }
    }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
function openExport() { stop(); $('xShare').hidden = true; $('xMsg').textContent = ''; $('dExp').showModal(); }
function library() {
  const l = store.get('kotta.lib') || {}, box = $('lib'); box.replaceChildren();
  Object.values(l).sort((a, b) => b.at - a.at).forEach(s => {
    const d = document.createElement('div'), o = document.createElement('button'), x = document.createElement('button');
    o.className = 'o' + (s.id === sc.id ? ' cur' : ''); o.textContent = (s.title || 'Névtelen kotta') + (s.id === sc.id ? ' (megnyitva)' : ''); o.onclick = () => { if (s.id !== sc.id) try { load(K.clean(s)); } catch { $('lMsg').textContent = 'Ezt a kottát nem sikerült megnyitni.'; return; } $('dLib').close(); };
    x.className = 'x'; x.textContent = 'Törlés'; x.disabled = s.id === sc.id; x.onclick = () => { if (x.dataset.s) { const q = store.get('kotta.lib') || {}; delete q[s.id]; store.set('kotta.lib', q); library(); } else { x.dataset.s = 1; x.textContent = 'Biztos törlöd?'; } };
    d.append(o, x); box.append(d);
  });
}
function dialogs() {
  for (let k = -7; k <= 7; k++) for (const s of ['sKey', 'cKey']) $(s).add(new Option(`${KN[k]} (${k ? Math.abs(k) + (k > 0 ? '♯' : '♭') : '–'})`, k));
  TIMES.forEach(t => { $('sTime').add(new Option(t, t)); $('cTime').add(new Option(t, t)); });
  $('cBar').onchange = () => fillChange(); $('fChg').onsubmit = () => putChange($('cTime').value, $('cKey').value); $('cDel').onclick = () => { putChange('', ''); $('dChg').close(); };
  $('fSet').onsubmit = applySetup; $('setup').onclick = $('name').onclick = openSetup; $('export').onclick = openExport;
  document.querySelectorAll('[data-close]').forEach(b => (b.onclick = () => b.closest('dialog').close()));
  document.querySelectorAll('dialog').forEach(d => d.addEventListener('pointerdown', e => { if (e.target === d) { const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close(); } }));
  FMT.forEach(([n, t, x, fn]) => {
    const b = document.createElement('button'), h = document.createElement('b'), s = document.createElement('span'); h.textContent = n; s.textContent = t; b.append(h, s); b.id = 'x-' + n.toLowerCase();
    b.onclick = async () => {
      const m = $('xMsg'), s = $('xShare'); s.hidden = true; m.textContent = 'Készül…';
      try { await deliver(fname() + x, await fn()); m.textContent = 'Elmentve: ' + fname() + x; }
      catch (e) {
        if (e?.code === 'tap') { // az iPhone új koppintást kér, ha a fájl elkészítése sokáig tartott
          m.textContent = 'Elkészült: ' + e.file.name; s.hidden = false;
          s.onclick = async () => { try { await navigator.share({ files: [e.file] }); s.hidden = true; } catch {} }; return;
        }
        m.textContent = { declined: 'A mentést megszakítottad.', rate_limited: 'Már nyitva van egy mentési kérés. Próbáld újra egy pillanat múlva.', host_unavailable: 'Ez az app nem tud fájlt menteni. Nyisd meg a kottaírót böngészőben.' }[e?.code] || 'Itt nem sikerült menteni. Nyisd meg a kottaírót böngészőben, és próbáld újra.'; }
    }; $('fmt').append(b);
  });
  $('files').onclick = () => { stop(); save(); library(); $('dLib').showModal(); };
  $('new').onclick = () => { $('dLib').close(); const s = K.blank(); s.clefs = [...sc.clefs]; load(s); mode = 'w'; render(); openSetup(); };
  $('open').onclick = () => $('file').click();
  $('file').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const s = K.clean(JSON.parse(await f.text())); if ((store.get('kotta.lib') || {})[s.id]) s.id = K.blank().id; load(s); $('dLib').close(); } catch { $('lMsg').textContent = 'Ez a fájl nem innen mentett kottafájl (.json), ezért nem nyitható meg.'; } };
  $('undo').onclick = () => travel(past, future); $('redo').onclick = () => travel(future, past); $('play').onclick = toggle;
  const z = f => { zoom = Math.max(.6, Math.min(2.2, zoom * f)); store.set('kotta.zoom', zoom); stop(); render(true); }; $('zi').onclick = () => z(1.15); $('zo').onclick = () => z(1 / 1.15);
  if ($('full')) $('full').onclick = () => setFull(!fs);
  // csak akkor lép ki, ha a böngésző valódi teljes képernyője tényleg be volt kapcsolva
  document.addEventListener('fullscreenchange', () => { if (document.fullscreenElement) nativeFs = true; else if (nativeFs) { nativeFs = false; if (Date.now() - fsAt > 800) setFull(false); } });
}
// ---------- kotta hangból ----------
const A = { buf: null, off: 0, notes: null, data: null, beat0: null, lead: null, job: 0, src: null }, MAXS = 240;
const show = id => { for (const s of ['aStart', 'aRec', 'aBusy', 'aRes']) $(s).hidden = s !== id; $('aBack').hidden = id !== 'aRes'; $('aMsg').textContent = ''; };
const say = t => ($('aMsg').textContent = t);
let engine;
const loadEngine = () => engine = engine || new Promise((ok, no) => { // a felismerő nagy fájl, csak akkor töltjük be, amikor kell
  const v = document.querySelector('script[src^="app.js"]').getAttribute('src').slice(6), s = document.createElement('script'); s.src = 'felismero.js' + v; s.onload = ok; s.onerror = () => { engine = null; s.remove(); no(Object.assign(new Error(), { code: 'engine' })); }; document.head.append(s);
});
function quiet() { A.src?.(); A.src = null; $('aHear').textContent = 'Kotta meghallgatása'; $('aOrig').textContent = 'Eredeti hang'; }
function endRec() { const q = recording; recording = null; if (!q) return null; clearInterval(q.iv); q.node.onaudioprocess = null; for (const n of [q.node, q.mic, q.clicks]) try { n.disconnect(); } catch {} q.stream.getTracks().forEach(t => t.stop()); try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {} return q; }
async function record() {
  stop(); quiet(); const bpm = Math.max(40, Math.min(200, +$('aBpm').value || 90)), time = $('aTime').value.split('/').map(Number), loud = $('aClick').checked, job = ++A.job;
  let stream; say('Engedélyezd a mikrofont…');
  try {
    if (!navigator.mediaDevices?.getUserMedia) throw 0;
    audio(); try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch {}
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  } catch (e) { try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {} return say(e?.name === 'NotFoundError' ? 'Nem találok mikrofont ezen az eszközön.' : 'Itt nem érhető el a mikrofon. Engedélyezd a böngésző beállításaiban, vagy vedd fel a darabot a telefon hangrögzítőjével, és nyisd meg a fájlt.'); }
  if (job !== A.job || !$('dAud').open) return stream.getTracks().forEach(t => t.stop());
  const mic = ac.createMediaStreamSource(stream), node = ac.createScriptProcessor(4096, 1, 1), clicks = ac.createGain(); clicks.connect(ac.destination); mic.connect(node); node.connect(ac.destination);
  const beat = 60 / bpm * 4 / time[1], t0 = ac.currentTime + .35 + beat * time[0], chunks = [], lvl = $('aLvl'), num = $('aBeat'); let first = null, next = -time[0], shown = null, n = 0;
  const click = (t, hi) => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.value = hi ? 1600 : 1100; g.gain.setValueAtTime(.35, t); g.gain.exponentialRampToValueAtTime(.001, t + .05); o.connect(g); g.connect(clicks); o.start(t); o.stop(t + .06); };
  node.onaudioprocess = e => {
    const x = e.inputBuffer.getChannelData(0), t = e.playbackTime - 2 * 4096 / ac.sampleRate; let m = 0; for (const v of x) m = Math.max(m, Math.abs(v)); lvl.style.width = Math.min(100, m * 140) + '%';
    if (t + 4096 / ac.sampleRate < t0 - .1) return; if (first === null) first = t; chunks.push(new Float32Array(x)); n += x.length;
    if (n / ac.sampleRate > MAXS) finish();
  };
  const iv = setInterval(() => {
    const now = ac.currentTime; while (t0 + next * beat < now + .2) { if (next < 0 || loud) click(Math.max(now, t0 + next * beat), next % time[0] === 0); next++; }
    const b = Math.floor((now - t0) / beat); if (b !== shown) { shown = b; num.textContent = ((b % time[0]) + time[0]) % time[0] + 1; num.classList.toggle('hit', b % time[0] === 0); $('aTxt').textContent = b < 0 ? 'Beszámolás… a következő 1-nél kezdj játszani.' : `Felvétel: ${Math.floor((now - t0) / 60)}:${String(Math.floor(now - t0) % 60).padStart(2, '0')}. A számok mutatják az ütést.`; }
  }, 25);
  recording = { iv, node, mic, clicks, stream, bpm, time, get data() { return { chunks, n, first }; }, t0 }; show('aRec');
}
async function finish() {
  const q = endRec(); if (!q) return; const { chunks, n, first } = q.data; if (n < ac.sampleRate / 2) { show('aStart'); return say('A felvétel túl rövid volt.'); }
  const b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); let i = 0; chunks.forEach(c => { d.set(c, i); i += c.length; });
  await understand(b, { bpm: q.bpm, time: q.time, beat0: q.t0 - first });
}
async function openAudio(f) {
  stop(); quiet(); audio(); show('aBusy'); $('aWhat').textContent = 'Hangfájl megnyitása…'; $('aPct').style.width = '0'; const job = ++A.job;
  let b; try { const raw = await f.arrayBuffer(); b = await new Promise((ok, no) => { const p = ac.decodeAudioData(raw, ok, no); p?.catch?.(no); }); }
  catch { if (job === A.job) { show('aStart'); say('Ezt a fájlt nem tudom lejátszani. MP3, M4A vagy WAV formátummal próbáld.'); } return; }
  if (job === A.job) await understand(b, { bpm: null, time: $('aTime').value.split('/').map(Number), beat0: null, name: f.name.replace(/\.[^.]+$/, '') });
}
async function understand(buf, o) {
  const job = ++A.job, gone = () => job !== A.job; show('aBusy'); $('aWhat').textContent = 'Felismerő betöltése…'; $('aPct').style.width = '0';
  try {
    await loadEngine(); const x = await Hang.resample(buf, 0, Math.min(buf.duration, MAXS)); if (gone()) return;
    if (!x) { show('aStart'); return say('A felvételen nem hallok semmit. Vidd közelebb a mikrofont, és próbáld újra.'); }
    const data = await Felismero.analyze(x, p => { if (gone()) return; $('aWhat').textContent = `Hangok felismerése… ${Math.round(p * 100)}%`; $('aPct').style.width = p * 100 + '%'; }, gone); if (gone() || !data) return;
    Object.assign(A, { buf, data, beat0: o.beat0, bpm: o.bpm, lead: null, name: o.name || '', long: buf.duration > MAXS });
    const t = o.time.join('/'); $('aTime2').value = t; $('aSens').value = 3; $('aMode').value = 'auto'; $('aUnit').value = 48; hear();
    const r = guess(); if (!r) { show('aStart'); return say('Nem találtam felismerhető hangokat. Közelebbről, háttérzaj nélkül próbáld újra.'); }
    show('aRes'); preview(r, true); if (A.long) say('A hangfájl első 4 percéből készült a kotta.');
  } catch (e) { if (gone()) return; show('aStart'); say(e?.code === 'engine' ? 'A felismerőt nem sikerült letölteni. Ellenőrizd az internetkapcsolatot, és próbáld újra.' : 'A felismerés nem sikerült ezen az eszközön. Próbáld rövidebb felvétellel.'); }
}
const hear = () => (A.notes = Felismero.notes(A.data, Hang.LEVELS[+$('aSens').value][0], .3));
const guess = () => Hang.toScore(A.notes, { rel: Hang.LEVELS[+$('aSens').value][1], bpm: A.bpm, time: $('aTime2').value.split('/').map(Number), unit: +$('aUnit').value, mode: $('aMode').value, beat0: A.beat0, lead: A.lead });
function preview(r, fresh) {
  quiet(); if (!r) return say('Ezzel a beállítással nem maradt hang. Válassz nagyobb érzékenységet.'); if (!fresh) say('');
  A.score = r.score; A.score.title = A.name; $('aTempo').value = r.bpm; const [n, d] = r.score.time, L = $('aLead'), u = 384 / d; L.replaceChildren(); for (let i = 0; i < n; i++) L.add(new Option(`${i + 1}. ütés`, i * u)); L.value = Math.floor(r.lead / u) * u;
  const box = $('aPrev'); box.replaceChildren(K.draw(r.score, { W: Math.max(360, Math.min(800, (box.clientWidth || 340) * 1.25)) }).svg);
}
function retune() { preview(guess()); }
/* Egyszerű lejátszás az előnézethez */
function listen(btn, startFn) { const on = A.src && A.srcBtn === btn; quiet(); if (on) return; audio(); const bus = ac.createGain(); bus.connect(master); const end = startFn(bus); A.srcBtn = btn; $(btn).textContent = 'Állj'; const tm = setTimeout(quiet, 1e3 * end.len + 400); A.src = () => { clearTimeout(tm); end.stop?.(); bus.disconnect(); }; }
function hearScore(bus) { const P = K.perform(A.score), spt = 60 / A.score.tempo / K.Q, t0 = ac.currentTime + .1; let i = 0; const f = () => { while (i < P.notes.length && t0 + P.notes[i].t * spt < ac.currentTime + .8) { const n = P.notes[i++]; tone(n.n, Math.max(ac.currentTime, t0 + n.t * spt), n.len * spt * .95, n.v, bus); } }; f(); const iv = setInterval(f, 150); return { len: P.end * spt, stop: () => clearInterval(iv) }; }
function hearOrig(bus) { const s = ac.createBufferSource(); s.buffer = A.buf; s.connect(bus); s.start(); return { len: Math.min(A.buf.duration, MAXS), stop: () => { try { s.stop(); } catch {} } }; }
function audioDialog() {
  if (!$('dAud')) return; // frissítés közben még a régi oldal is betöltődhet
  TIMES.forEach(t => { $('aTime').add(new Option(t, t)); $('aTime2').add(new Option(t, t)); }); $('aTime').value = '4/4';
  $('audio').onclick = () => { stop(); show('aStart'); $('dAud').showModal(); };
  $('dAud').addEventListener('close', () => { A.job++; endRec(); quiet(); A.buf = A.data = A.notes = null; $('aPrev').replaceChildren(); });
  $('aMic').onclick = record; $('aStop').onclick = finish; $('aFile').onclick = () => { audio(); $('aInp').click(); };
  $('aInp').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) openAudio(f); };
  $('aBack').onclick = () => { quiet(); show('aStart'); };
  const bpm = v => { A.bpm = Math.max(20, Math.min(300, Math.round(v) || 90)); A.beat0 = null; if (A.lead === null) A.lead = +$('aLead').value || 0; retune(); };
  $('aTempo').onchange = e => bpm(+e.target.value); $('aHalf').onclick = () => bpm($('aTempo').value / 2); $('aDbl').onclick = () => bpm($('aTempo').value * 2);
  $('aTime2').onchange = () => { A.lead = null; retune(); }; $('aUnit').onchange = $('aMode').onchange = retune; $('aLead').onchange = e => { A.lead = +e.target.value; retune(); }; $('aSens').onchange = () => { hear(); retune(); };
  $('aHear').onclick = () => listen('aHear', hearScore); $('aOrig').onclick = () => listen('aOrig', hearOrig);
  $('aUse').onclick = () => { const s = K.clean(A.score); $('dAud').close(); load(s); setMode('e'); $('main').scrollTop = 0; };
}

// ---------- indulás ----------
function start(d) {
  build(); dialogs(); audioDialog(); wire(); zoom = +store.get('kotta.zoom') || 1;
  let s = null; try { s = K.clean(d?.sc || (store.get('kotta.lib') || {})[store.get('kotta.cur')]); } catch {}
  sc = s || sample(); sel = { st: 0, i: sc.parts[0].length - 1 }; if (d?.sel && sc.parts[d.sel.st]?.[d.sel.i]) sel = d.sel;
  render(true); $('piano').scrollLeft = 38 * 14 - 20;
  let w = $('sheet').clientWidth; const ro = new ResizeObserver(() => { const n = $('sheet').clientWidth; if (n !== w) { w = n; stop(); render(true); } }); ro.observe($('main'));
}
const hot = window.claude?.hot; hot?.snapshot?.(() => ({ sc, sel }));
if (hot?.ready) hot.ready(start); else start(hot?.data);
// Önálló webalkalmazásként: internet nélküli működés, tartós tárhely
if (!hosted && location.protocol.startsWith('http')) {
  const sw = navigator.serviceWorker, had = sw?.controller, t0 = Date.now(); sw?.register('sw.js').catch(() => {});
  // új verzió érkezett indulás közben: egyszeri újratöltés, a kotta automatikusan mentve van
  sw?.addEventListener('controllerchange', () => { if (had && Date.now() - t0 < 15000 && !past.length && !document.querySelector('dialog[open]')) location.reload(); }, { once: true });
  navigator.storage?.persist?.().catch(() => {}); }
}
