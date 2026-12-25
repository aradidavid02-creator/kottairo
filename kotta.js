/* kotta.js – a kottaszerkesztő "motorja": adatmodell, ütemezés, rajzolás, exportok.
   Nem tud a felületről, ezért telefonos alkalmazásba változtatás nélkül átvihető.
   Hang: {k:[{s,a}], d, dot, trip, rest, tie, slur, sep (külön zászló, gerenda nélkül), art:[], dyn, ly, ch}
   s = hangfok (oktáv*7 + 0..6, C=0), a = módosítás félhangban, d = 1,2,4,8,16,32 */
const Kotta = (() => {
  const Q = 96, LET = 'CDEFGAB', SEMI = [0, 2, 4, 5, 7, 9, 11];
  const CLEF = { treble: { b: 30, rest: 'b/4', whole: 'd/5' }, bass: { b: 18, rest: 'd/3', whole: 'f/3' }, alto: { b: 24, rest: 'c/4', whole: 'e/4' } };
  const VKEY = { '-7': 'Cb', '-6': 'Gb', '-5': 'Db', '-4': 'Ab', '-3': 'Eb', '-2': 'Bb', '-1': 'F', 0: 'C', 1: 'G', 2: 'D', 3: 'A', 4: 'E', 5: 'B', 6: 'F#', 7: 'C#' };
  const LEN = [[576, 1, 1], [384, 1, 0], [288, 2, 1], [192, 2, 0], [144, 4, 1], [96, 4, 0], [72, 8, 1], [48, 8, 0], [36, 16, 1], [24, 16, 0], [12, 32, 0]];
  const INK = '#111', SEL = '#1557ff', PAD = '#c9c3c5';

  const ticks = e => 4 * Q / e.d * (e.dot ? 1.5 : 1) * (e.trip ? 2 / 3 : 1);
  /* sc.chg = {ütemindex: {time?, key?}} – az adott ütemtől érvényes váltások */
  const at = (sc, m, f) => { let b = 0, v = sc[f]; for (const q in sc.chg || {}) if (+q <= m && +q > b && sc.chg[q][f] != null) { b = +q; v = sc.chg[q][f]; } return v; };
  const timeAt = (sc, m) => at(sc, m, 'time'), keyAt = (sc, m) => at(sc, m, 'key');
  const full = (sc, m = 0) => { const t = timeAt(sc, m); return t[0] * 4 * Q / t[1]; };
  const cap = (sc, m) => m === 0 && sc.pickup > 0 && sc.pickup < full(sc) ? sc.pickup : full(sc, m);
  const midi = k => 12 * (Math.floor(k.s / 7) + 1) + SEMI[k.s % 7] + k.a;
  const keyAlt = (sc, s, m = 0) => {
    const l = s % 7, f = keyAt(sc, m);
    if (f > 0 && [3, 0, 4, 1, 5, 2, 6].indexOf(l) < f) return 1;
    if (f < 0 && [6, 2, 5, 1, 4, 0, 3].indexOf(l) < -f) return -1;
    return 0;
  };
  const spell = (sc, n, m = 0) => {
    const all = [];
    for (let s = 0; s < 70; s++) for (const a of [-1, 0, 1]) if (midi({ s, a }) === n) all.push({ s, a });
    return all.find(k => k.a === keyAlt(sc, k.s, m)) || all.find(k => k.a === 0) || all.find(k => k.a === (keyAt(sc, m) < 0 ? -1 : 1));
  };
  const name = k => {
    const l = k.s % 7, o = Math.floor(k.s / 7);
    let n = 'cdefgah'[l];
    if (k.a === 1) n += 'isz';
    if (k.a === -1) n = ['cesz', 'desz', 'esz', 'fesz', 'gesz', 'asz', 'b'][l];
    return o >= 3 ? n + '′'.repeat(o - 3) : n[0].toUpperCase() + n.slice(1) + '‚'.repeat(2 - o);
  };

  function split(t) { const r = []; for (const [n, d, dot] of LEN) while (t >= n) { r.push({ d, dot: !!dot }); t -= n; } return r; }

  /* A hangok folyamát ütemekre osztja; ütemvonalon átlógó hang átkötéssel kettéválik. */
  function layout(sc) {
    const bars = [], n = sc.clefs.length, ends = [];
    const bar = m => bars[m] || (bars[m] = Array.from({ length: n }, () => []));
    for (let st = 0; st < n; st++) {
      let m = 0, pos = 0;
      const put = (p, t) => { bar(m)[st].push({ ...p, t: pos, len: t }); pos += t; if (pos >= cap(sc, m) - .01) { m++; pos = 0; } };
      (sc.parts[st] || []).forEach((e, i) => {
        const T = ticks(e), rem = cap(sc, m) - pos, base = { i, e, trip: !!e.trip };
        if (T <= rem + .01 || e.trip || Math.abs(rem % 12) > .01) return put({ ...base, d: e.d, dot: !!e.dot, first: true, out: !!e.tie }, T);
        let left = T, first = true;
        while (left > .01) {
          const chunk = Math.min(left, cap(sc, m) - pos);
          left -= chunk;
          const ps = split(chunk);
          ps.forEach((p, j) => { put({ ...base, ...p, first, out: j < ps.length - 1 || left > .01 || !!e.tie }, ticks(p)); first = false; });
        }
      });
      ends[st] = { m, pos };
    }
    for (let m = 0; m < bars.length; m++) bar(m);
    return { bars, ends };
  }
  const groups = ps => {
    const out = []; let g = [], sum = 0, min = 1e9;
    ps.forEach((p, j) => {
      if (!p.trip) { if (g.length) out.push(g); g = []; sum = 0; min = 1e9; return; }
      g.push(j); sum += p.len; min = Math.min(min, 4 * Q / p.d);
      if (Math.abs(sum % (2 * min)) < .01) { out.push(g); g = []; sum = 0; min = 1e9; }
    });
    if (g.length) out.push(g);
    return out;
  };
  /* Mely hangok kerülnek közös gerendára. A sep jelű hang önálló zászlót kap; all: a jelölés nélküli alapállapot. */
  function beamRuns(sc, m, ps, all) {
    const VF = Vex.Flow, ns = ps.map(p => { const v = new VF.StaveNote({ keys: ['b/4'], duration: p.d + (p.e.rest ? 'r' : ''), dots: p.dot ? 1 : 0 }); if (p.dot) VF.Dot.buildAndAttach([v]); return v; });
    groups(ps).forEach(g => new VF.Tuplet(g.map(j => ns[j]), { num_notes: 3, notes_occupied: 2 }));
    const out = [];
    VF.Beam.generateBeams(ns, { groups: VF.Beam.getDefaultBeamGroups(timeAt(sc, m).join('/')) }).forEach(b => {
      let run = []; const end = () => { if (run.length > 1) out.push(run); run = []; };
      b.getNotes().forEach(v => { const j = ns.indexOf(v); if (ps[j].e.sep && !all) end(); else run.push(j); }); end();
    });
    return out;
  }
  /* Kiegészítő szünetek a hiányos ütemek végére (kis értéktől a nagy felé). */
  function padBar(sc, m, ps) {
    const len = ps.reduce((a, p) => a + p.len, 0), rem = cap(sc, m) - len;
    if (rem < 11.9) return ps;
    if (!ps.length) return [{ pad: true, whole: true, d: 1, t: 0, len: rem, e: { rest: true } }];
    let t = len; const r = Math.floor(rem / 12 + .01) * 12;
    return ps.concat(split(r).reverse().map(p => { const o = { ...p, pad: true, t, len: ticks(p), e: { rest: true } }; t += o.len; return o; }));
  }
  /* Kiírandó módosítójelek egy ütemben */
  function accidentals(sc, ps, prevTied, m) {
    const state = {};
    return ps.map((p, j) => p.e.rest ? [] : p.e.k.map(k => {
      const was = k.s in state ? state[k.s] : keyAlt(sc, k.s, m);
      const tied = j ? ps[j - 1].out && !ps[j - 1].e.rest && ps[j - 1].e.k.some(q => q.s === k.s && q.a === k.a) : prevTied?.(k);
      if (tied && j === 0) return null;
      state[k.s] = k.a;
      return was === k.a ? null : k.a;
    }));
  }
  const NS = 'http://www.w3.org/2000/svg';
  let mctx;
  const tw = (s, font) => { mctx = mctx || document.createElement('canvas').getContext('2d'); mctx.font = font; return mctx.measureText(s).width; };
  const SERIF = "Georgia, 'Times New Roman', serif";

  /* Rajzolás. o: {W, pageH, screen, sel, caret, minBars} → {svg, W, H, pages, hits, rows} */
  function draw(sc, o) {
    const VF = Vex.Flow, n = sc.clefs.length, L = layout(sc), rep = sc.rep || {};
    let count = L.bars.length;
    if (o.screen) count = Math.max(o.minBars || 4, L.bars.length + (L.ends.some(e => e.m === L.bars.length) ? 1 : 0));
    count = Math.max(count, 1, ...(o.screen ? [...Object.keys(rep), ...Object.keys(sc.chg || {})].map(k => +k + 1) : [0]));
    const M = 18, brace = n > 1 ? 16 : 0;
    const bars = [];
    const tiedFrom = (m, st) => k => { const a = m && L.bars[m - 1]?.[st], p = a && a[a.length - 1]; return !!p && p.out && !p.e.rest && p.e.k.some(q => q.s === k.s && q.a === k.a); };
    for (let m = 0; m < count; m++) {
      const b = { m, st: [], voices: [], over: false }; bars.push(b);
      for (let st = 0; st < n; st++) {
        const raw = L.bars[m]?.[st] || [], clef = sc.clefs[st];
        const len = raw.reduce((a, p) => a + p.len, 0);
        if (len > cap(sc, m) + .01) b.over = true;
        const ps = o.screen && !raw.length ? [] : padBar(sc, m, raw), acc = accidentals(sc, ps, tiedFrom(m, st), m);
        const notes = ps.map((p, j) => {
          const rest = p.e.rest;
          const v = new VF.StaveNote({
            clef, auto_stem: true, duration: p.d + (rest ? 'r' : ''), dots: p.dot ? 1 : 0, align_center: !!p.whole,
            keys: rest ? [p.d === 1 ? CLEF[clef].whole : CLEF[clef].rest] : p.e.k.map(k => LET[k.s % 7].toLowerCase() + '/' + Math.floor(k.s / 7))
          });
          if (p.dot) VF.Dot.buildAndAttach([v], { all: true });
          acc[j].forEach((a, x) => a !== null && v.addModifier(new VF.Accidental({ '-2': 'bb', '-1': 'b', 0: 'n', 1: '#', 2: '##' }[a]), x));
          if (p.pad && o.screen) { v.setStyle({ fillStyle: PAD, strokeStyle: PAD }); }
          const s = o.sel;
          if (s && s.st === st && s.i === p.i && !p.pad) {
            const c = { fillStyle: SEL, strokeStyle: SEL };
            if (s.k == null || rest) { v.setStyle(c); v.setLedgerLineStyle({ strokeStyle: INK }); } else v.setKeyStyle(Math.min(s.k, p.e.k.length - 1), c);
          }
          return v;
        });
        const tups = groups(ps).map(g => new VF.Tuplet(g.map(j => notes[j]), { num_notes: 3, notes_occupied: 2, ratioed: false, bracketed: g.length < 3 || g.some(j => ps[j].d < 8 || ps[j].e.rest || ps[j].e.sep) }));
        const beams = beamRuns(sc, m, ps).map(g => new VF.Beam(g.map(j => notes[j]), true));
        notes.forEach((v, j) => {
          const p = ps[j]; if (!p.first) return;
          (p.e.art || []).forEach(a => {
            const up = a === 'a@a' || a === 'a^' || p.e.rest || v.getStemDirection() === -1;
            v.addModifier(new VF.Articulation(a).setPosition(up ? 3 : 4), 0);
          });
        });
        tups.forEach((t, x) => { const g = groups(ps)[x]; t.setTupletLocation(notes[g[0]].getStemDirection() === -1 ? -1 : 1); });
        let voice = null;
        if (notes.length) { voice = new VF.Voice({ num_beats: timeAt(sc, m)[0], beat_value: timeAt(sc, m)[1] }).setMode(VF.Voice.Mode.SOFT).addTickables(notes); b.voices.push(voice); }
        b.st.push({ ps, notes, beams, tups, voice });
      }
      let min = 0;
      if (b.voices.length) {
        b.fmt = new VF.Formatter(); b.voices.forEach(v => b.fmt.joinVoices([v]));
        min = b.fmt.preCalculateMinTotalWidth(b.voices);
      }
      const ly = Math.max(0, ...b.st.map(s => s.ps.reduce((a, p) => a + Math.max(p.first && p.e.ly ? tw(p.e.ly, `14px ${SERIF}`) + 9 : 0, p.first && p.e.ch ? tw(p.e.ch, `bold 14px ${SERIF}`) + 6 : 0, 12), 0)));
      b.w = Math.max(min * 1.35 + 34, ly + 34, o.screen ? 84 : 70);
    }
    // m ütem vonalrendszere; head: sor eleje, end: figyelmeztető jelzés a sor végén a következő ütem váltásáról
    const chg = m => (m > 0 && m < count && sc.chg?.[m]) || {};
    const keySig = (s, m, pos) => { const now = keyAt(sc, m), was = keyAt(sc, m - 1); if (now !== was) s.addKeySignature(VKEY[now], now === 0 || now * was < 0 || Math.abs(now) < Math.abs(was) ? VKEY[was] : undefined, pos); };
    const mk = (x, y, w, clef, m, head, end) => {
      const s = new VF.Stave(x, y, w, { space_above_staff_ln: 0, space_below_staff_ln: 0 }), c = chg(m), e = end ? chg(m + 1) : {};
      if (head) { s.addClef(clef); if (keyAt(sc, m)) s.addKeySignature(VKEY[keyAt(sc, m)]); } else if (c.key != null) keySig(s, m);
      if (!m || c.time) s.addTimeSignature(timeAt(sc, m).join('/'));
      if (e.key != null) keySig(s, m + 1, 6);
      if (e.time) s.addEndTimeSignature(e.time.join('/'));
      return s;
    };
    const pre = (m, head) => Math.max(...sc.clefs.map(c => mk(0, 0, 400, c, m, head).getNoteStartX()));
    const plain = new VF.Stave(0, 0, 400).getNoteStartX();
    bars.forEach(b => { const c = chg(b.m), n = chg(b.m + 1); b.pre = c.time || c.key != null ? pre(b.m, false) - plain : 0; b.head = pre(b.m, true); b.end = 0; if (n.time || n.key != null) b.end = Math.max(...sc.clefs.map(q => 400 - mk(0, 0, 400, q, b.m, false, true).getNoteEndX())); });
    const W = Math.max(o.W, ...bars.map((b, i) => b.w + b.head + b.end + 2 * M + brace));
    const inner = W - 2 * M - brace;
    // sorokra tördelés
    const sys = []; let row = null;
    bars.forEach(b => {
      if (!row || row.w + b.pre + b.w + b.end > inner) { row = { bars: [], head: b.head }; row.w = row.head; sys.push(row); }
      row.bars.push(b); b.sys = sys.length - 1; row.w += b.w + (row.bars.length > 1 ? b.pre : 0);
    });
    sys.forEach((r, i) => { r.end = i < sys.length - 1 ? r.bars[r.bars.length - 1].end : 0; r.w += r.end; });
    const host = document.createElement('div');
    const R = new VF.Renderer(host, VF.Renderer.Backends.SVG); R.resize(W, 100);
    const ctx = R.getContext(), svg = host.querySelector('svg');
    const text = (s, x, y, size, a = {}) => {
      const t = document.createElementNS(NS, 'text'); t.textContent = s;
      for (const [k, v] of Object.entries({ x, y, 'font-size': size, 'font-family': SERIF, fill: INK, stroke: 'none', ...a })) t.setAttribute(k, v);
      svg.appendChild(t); return t;
    };
    const shape = (tag, a, before) => { const e = document.createElementNS(NS, tag); for (const k in a) e.setAttribute(k, a[k]); before ? svg.insertBefore(e, svg.firstChild) : svg.appendChild(e); return e; };
    let y = 26, page = 0;
    if (sc.title) {
      let size = 27; const w = tw(sc.title, `27px ${SERIF}`); if (w > W - 40) size = 27 * (W - 40) / w;
      text(sc.title, W / 2, y + 22, size, { 'text-anchor': 'middle', class: 'cim' }); y += 36;
    }
    if (sc.composer) { text(sc.composer, W - M, y + 14, 14, { 'text-anchor': 'end', 'font-style': 'italic', class: 'cim' }); y += 18; }
    const hits = [], rows = [], flow = sc.clefs.map(() => []);
    sys.forEach((r, si) => {
      const lines = sc.clefs.map((c, st) => {
        const b = CLEF[c].b; let hi = 0, lo = 0, ch = 0, ly = 0, dy = 0;
        r.bars.forEach(bar => bar.st[st].ps.forEach(p => {
          (p.e.k || []).forEach(k => { hi = Math.max(hi, k.s - b - 8); lo = Math.max(lo, b - k.s); });
          if (p.e.ch) ch = 1; if (p.e.ly) ly = 1; if (p.e.dyn) dy = 1;
          if (p.e.art || p.trip) { hi = Math.max(hi, 2); lo = Math.max(lo, 1); }
        }));
        const up = (st ? 22 : 14) + hi * 5 + (hi ? 8 : 0), dn = (ly || dy ? 21 : 14) + lo * 5 + (lo ? 6 : 0);
        return { up: up + (ch ? 20 : 0), dn: dn + (dy ? 24 : 0) + (ly ? 22 : 0), chY: up + 2, dyY: dn + 14, lyY: dn + (dy ? 24 : 0) + 12 };
      });
      const tempo = si === 0 && sc.tempo ? 24 : 0;
      const H = lines.reduce((a, l) => a + l.up + 40 + l.dn, 0) + tempo + 14;
      if (o.pageH && y + H > (page + 1) * o.pageH - 24) { page++; y = page * o.pageH + 34; }
      y += tempo;
      const last = si === sys.length - 1, room = inner - r.w;
      const fill = !last || room < inner * .3 || (o.screen && r.bars.length > 2);
      const sumw = r.bars.reduce((a, b) => a + b.w, 0);
      let yy = y; const tops = lines.map(l => { yy += l.up; const t = yy; yy += 40 + l.dn; return t; });
      let x = M + brace; const x0 = x, first = [], sEnd = [];
      r.bars.forEach((b, bi) => {
        const w = b.w + (fill ? room * b.w / sumw : 0) + (bi ? b.pre : r.head) + (bi === r.bars.length - 1 ? r.end : 0);
        const staves = tops.map((t, st) => mk(x, t, w, sc.clefs[st], b.m, bi === 0, r.end && bi === r.bars.length - 1));
        const rp = rep[b.m] || {};
        staves.forEach(s => {
          if (rp.s) s.setBegBarType(VF.Barline.type.REPEAT_BEGIN);
          if (rp.e) s.setEndBarType(VF.Barline.type.REPEAT_END);
          else if (b.m === count - 1) s.setEndBarType(o.screen && !b.voices.length ? VF.Barline.type.SINGLE : VF.Barline.type.END);
        });
        const nx = Math.max(...staves.map(s => s.getNoteStartX()));
        staves.forEach(s => { s.setNoteStartX(nx); s.setContext(ctx).draw(); });
        if (b.over && o.screen) shape('rect', { x: x + 1, y: tops[0] - 6, width: w - 2, height: tops[n - 1] - tops[0] + 52, fill: '#ffd9d6', stroke: 'none' }, true);
        if (n > 1) {
          const con = t => new VF.StaveConnector(staves[0], staves[n - 1]).setType(t).setContext(ctx).draw();
          if (bi === 0) { con('singleLeft'); if (n > 1 && sc.clefs[n - 1] === 'bass') new VF.StaveConnector(staves[n - 2], staves[n - 1]).setType('brace').setContext(ctx).draw(); else con('bracket'); }
          if (rp.s && bi) con('boldDoubleLeft'); if (rp.e) con('boldDoubleRight'); else if (b.m === count - 1 && !(o.screen && !b.voices.length)) con('boldDoubleRight'); else con('singleRight');
        }
        if (b.voices.length) {
          b.st.forEach((s, st) => s.voice && s.voice.setStave(staves[st]));
          b.fmt.format(b.voices, Math.max(20, x + w - nx - 24 - (bi === r.bars.length - 1 ? r.end : 0)));
        }
        b.st.forEach((s, st) => {
          if (s.voice) s.voice.draw(ctx, staves[st]);
          s.beams.forEach(q => q.setContext(ctx).draw());
          s.tups.forEach(q => q.setContext(ctx).draw());
          s.notes.forEach((v, j) => {
            const p = s.ps[j]; if (p.pad) return;
            flow[st].push({ v, p, si });
            const a = v.getAbsoluteX(), hx0 = p.e.rest ? a : v.getNoteHeadBeginX(), hx1 = p.e.rest ? a + 11 : v.getNoteHeadEndX(), cx = (hx0 + hx1) / 2;
            hits.push({ st, i: p.i, first: p.first, x0: hx0, x1: hx1, ys: v.getYs(), si, m: b.m, t: p.t, ks: p.e.rest ? [] : p.e.k.map(k => k.s) });
            if (!p.first) return;
            const l = lines[st], T = tops[st];
            if (p.e.ch) text(p.e.ch, hx0, T - l.chY, 14, { 'font-weight': 'bold' });
            if (p.e.ly) text(p.e.ly, cx, T + 40 + l.lyY, 14, { 'text-anchor': 'middle' });
            if (p.e.dyn) text(p.e.dyn, cx, T + 40 + l.dyY, 18, { 'text-anchor': 'middle', 'font-style': 'italic', 'font-weight': 'bold' });
          });
        });
        if (bi === 0) first.push(nx);
        staves.forEach((s, st) => (sEnd[st] = s));
        b.x = x; b.wd = w; b.nx = nx;
        if (bi === 0 && si) text(b.m + (cap(sc, 0) < full(sc) ? 0 : 1), x0, tops[0] - 8, 10, { fill: '#666' });
        x += w;
      });
      if (tempo) { text('♩', x0 + 2, tops[0] - lines[0].up - 2, 18, { 'font-family': "'Noto Music','Segoe UI Symbol','Apple Symbols',serif" }); text('= ' + sc.tempo, x0 + 16, tops[0] - lines[0].up - 2, 14); }
      rows.push({ si, y0: y - tempo, y1: yy, x0, x1: x, nx: first[0], tops, bars: r.bars.map(b => ({ m: b.m, x: b.x, w: b.wd, nx: b.nx })) });
      y = yy + 14;
    });
    // átkötések, ívek
    const same = (a, b) => a.si === b.si;
    flow.forEach(f => {
      f.forEach((a, j) => {
        const b = f[j + 1];
        if (!a.p.out || a.p.e.rest || !b || b.p.e.rest) return;
        const fi = [], li = [];
        a.p.e.k.forEach((k, x) => { const z = b.p.e.k.findIndex(q => q.s === k.s && q.a === k.a); if (z >= 0) { fi.push(x); li.push(z); } });
        if (!fi.length) return;
        const dir = -a.v.getStemDirection();
        const tie = (p, q) => { const t = new VF.StaveTie({ first_note: p, last_note: q, first_indices: fi, last_indices: li }); t.setDirection(dir); t.setContext(ctx).draw(); };
        if (same(a, b)) tie(a.v, b.v); else { tie(a.v, null); tie(null, b.v); }
      });
      const fs = f.filter(q => q.p.first);
      for (let j = 0; j < fs.length; j++) {
        if (!fs[j].p.e.slur) continue;
        const s = j; while (j < fs.length && fs[j].p.e.slur) j++;
        if (j >= fs.length) j = fs.length - 1; if (j === s) continue;
        const grp = fs.slice(s, j + 1); let hiY = 1e9, loY = 0;
        const seg = [...new Set(grp.map(g => g.si))];
        seg.forEach((si, z) => {
          const g = grp.filter(q => q.si === si), A = g[0], B = g[g.length - 1];
          const down = g.filter(q => q.v.getStemDirection() === 1 || q.p.e.rest).length > g.length / 2;
          const rowx = rows[si], ax = z ? rowx.nx - 8 : (A.v.getNoteHeadBeginX() + A.v.getNoteHeadEndX()) / 2, bx = z < seg.length - 1 ? rowx.x1 - 4 : (B.v.getNoteHeadBeginX() + B.v.getNoteHeadEndX()) / 2;
          const edge = q => { const Y = q.v.getYs(); return down ? Math.max(...Y) + 11 : Math.min(...Y) - 11; };
          const ay = edge(A), by = edge(B), sg = down ? 1 : -1;
          let ext = 0; g.forEach(q => { const xx = q.v.getAbsoluteX(), u = bx > ax ? (xx - ax) / (bx - ax) : 0; ext = Math.max(ext, sg * (edge(q) - (ay + (by - ay) * u))); });
          const h = Math.min(12, 6 + (bx - ax) * .06) + ext * 1.35, c1 = ax + (bx - ax) * .25, c2 = ax + (bx - ax) * .75;
          shape('path', { d: `M${ax} ${ay}C${c1} ${ay + sg * h} ${c2} ${by + sg * h} ${bx} ${by}C${c2} ${by + sg * (h + 3)} ${c1} ${ay + sg * (h + 3)} ${ax} ${ay}Z`, fill: INK, stroke: INK, 'stroke-width': .5 });
        });
      }
    });
    const H = o.pageH ? (page + 1) * o.pageH : Math.ceil(y + 10);
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`); svg.setAttribute('width', W); svg.setAttribute('height', H); svg.removeAttribute('style');
    svg.setAttribute('xmlns', NS);
    return { svg, W, H, pages: page + 1, hits, rows, count, L };
  }

  /* Lejátszási lista ismétlésekkel, összevont átkötésekkel (idő: tick) */
  function perform(sc) {
    const { bars } = layout(sc), rep = sc.rep || {}, order = []; let s = 0;
    for (let m = 0; m < bars.length; m++) { if (rep[m]?.s) s = m; order.push(m); if (rep[m]?.e) { for (let q = s; q <= m; q++) order.push(q); s = m + 1; } }
    const out = [], marks = [], starts = []; let t = 0; const open = sc.clefs.map(() => ({}));
    let vel = sc.clefs.map(() => 80); const V = { pp: 38, p: 52, mp: 66, mf: 80, f: 98, ff: 114, sf: 110 };
    order.forEach(m => {
      let len = cap(sc, m); starts.push({ t, m });
      bars[m].forEach((ps, st) => {
        ps.forEach(p => {
          len = Math.max(len, p.t + p.len);
          if (p.first && p.e.dyn) vel[st] = V[p.e.dyn];
          marks.push({ t: t + p.t, st, i: p.i, m, pt: p.t });
          const nw = {};
          if (!p.e.rest) p.e.k.forEach(k => {
            const n = midi(k), prev = open[st][n]; let ev;
            if (prev && Math.abs(prev.t + prev.len - t - p.t) < 1) { ev = prev; ev.len += p.len; }
            else { ev = { t: t + p.t, len: p.len, n, st, v: Math.min(127, vel[st] + ((p.e.art || []).some(a => a === 'a>' || a === 'a^') ? 18 : 0)), short: (p.e.art || []).includes('a.') }; out.push(ev); }
            if (p.out) nw[n] = ev;
          });
          open[st] = nw;
        });
      });
      t += len;
    });
    return { notes: out.sort((a, b) => a.t - b.t), marks: marks.sort((a, b) => a.t - b.t), starts, end: t };
  }

  function toMidi(sc) {
    const P = perform(sc), vl = n => { const b = [n & 127]; while (n >>= 7) b.unshift(n & 127 | 128); return b; };
    const u32 = n => [n >>> 24, n >>> 16 & 255, n >>> 8 & 255, n & 255], str = s => [...new TextEncoder().encode(s)];
    const track = ev => { let last = 0; const b = []; ev.sort((a, b) => a[0] - b[0] || a[2] - b[2]).forEach(([t, d]) => { t = Math.round(t); b.push(...vl(t - last), ...d); last = t; }); b.push(0, 255, 47, 0); return [...str('MTrk'), ...u32(b.length), ...b]; };
    const us = Math.round(6e7 / (sc.tempo || 100)), T = str(sc.title || 'Kotta');
    const meta = [[0, [255, 3, ...vl(T.length), ...T], 0], [0, [255, 81, 3, us >> 16, us >> 8 & 255, us & 255], 0], ];
    let lt = '', lk = null;
    (P.starts.length ? P.starts : [{ t: 0, m: 0 }]).forEach(({ t, m }) => {
      const a = timeAt(sc, m), b = keyAt(sc, m);
      if (String(a) !== lt) { meta.push([t, [255, 88, 4, a[0], Math.log2(a[1]), 24, 8], 0]); lt = String(a); }
      if (b !== lk) { meta.push([t, [255, 89, 2, b & 255, 0], 0]); lk = b; }
    });
    const trs = [track(meta), ...sc.clefs.map((_, st) => track(P.notes.filter(n => n.st === st).flatMap(n => [[n.t, [144 + st, n.n, n.v], 1], [n.t + n.len * (n.short ? .5 : .96), [128 + st, n.n, 0], 0]])))];
    return new Uint8Array([...str('MThd'), 0, 0, 0, 6, 0, 1, 0, trs.length, 0, Q, ...trs.flat()]);
  }

  function toMusicXML(sc) {
    const { bars } = layout(sc), rep = sc.rep || {}, esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const TY = { 1: 'whole', 2: 'half', 4: 'quarter', 8: 'eighth', 16: '16th', 32: '32nd' }, AC = { '-1': 'flat', 0: 'natural', 1: 'sharp', 2: 'double-sharp', '-2': 'flat-flat' };
    const CL = { treble: 'G</sign><line>2', bass: 'F</sign><line>4', alto: 'C</sign><line>3' }, AR = { 'a.': 'staccato', 'a-': 'tenuto', 'a>': 'accent', 'a^': 'strong-accent' };
    const n = sc.clefs.length, B = bars.length ? bars : [sc.clefs.map(() => [])], pick = cap(sc, 0) < full(sc);
    const part = st => B.map((bar, m) => {
      const ps = padBar(sc, m, bar[st]), prev = m ? B[m - 1][st] : [], lp = prev[prev.length - 1];
      const tied = k => !!lp && lp.out && !lp.e.rest && lp.e.k.some(q => q.s === k.s && q.a === k.a);
      const acc = accidentals(sc, ps, tied, m), gs = groups(ps), runs = beamRuns(sc, m, ps), lev = j => Math.log2(ps[j].d) - 2;
      let x = `<measure number="${m + (pick ? 0 : 1)}"${pick && !m ? ' implicit="yes"' : ''}>`;
      if (rep[m]?.s) x += '<barline location="left"><bar-style>heavy-light</bar-style><repeat direction="forward"/></barline>';
      if (!m) x += `<attributes><divisions>${Q}</divisions><key><fifths>${sc.key}</fifths></key><time><beats>${sc.time[0]}</beats><beat-type>${sc.time[1]}</beat-type></time><clef><sign>${CL[sc.clefs[st]]}</line></clef></attributes>`;
      else if (sc.chg?.[m]) { const c = sc.chg[m]; x += '<attributes>' + (c.key != null ? `<key><fifths>${c.key}</fifths></key>` : '') + (c.time ? `<time><beats>${c.time[0]}</beats><beat-type>${c.time[1]}</beat-type></time>` : '') + '</attributes>'; }
      if (!m && !st && sc.tempo) x += `<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${sc.tempo}</per-minute></metronome></direction-type><sound tempo="${sc.tempo}"/></direction>`;
      ps.forEach((p, j) => {
        const e = p.e, i = p.i, evs = sc.parts[st];
        if (p.first && e.ch) x += `<direction placement="above"><direction-type><words font-weight="bold">${esc(e.ch)}</words></direction-type></direction>`;
        if (p.first && e.dyn) x += `<direction placement="below"><direction-type><dynamics><${e.dyn}/></dynamics></direction-type></direction>`;
        const g = gs.find(g => g.includes(j)), before = j ? ps[j - 1] : lp;
        const after = ps[j + 1] || B[m + 1]?.[st][0];
        (e.rest ? [null] : e.k).forEach((k, c) => {
          const has = q => q && !q.e.rest && k && q.e.k.some(z => z.s === k.s && z.a === k.a);
          const tin = !!before && before.out && has(before), tout = !!p.out && has(after);
          x += '<note>' + (c ? '<chord/>' : '') + (k ? `<pitch><step>${LET[k.s % 7]}</step>${k.a ? `<alter>${k.a}</alter>` : ''}<octave>${Math.floor(k.s / 7)}</octave></pitch>` : p.whole ? '<rest measure="yes"/>' : '<rest/>');
          x += `<duration>${Math.round(p.len)}</duration>` + (tin ? '<tie type="stop"/>' : '') + (tout ? '<tie type="start"/>' : '') + '<voice>1</voice>' + (p.whole ? '' : `<type>${TY[p.d]}</type>`) + (p.dot ? '<dot/>' : '');
          if (k && acc[j][c] !== null) x += `<accidental>${AC[acc[j][c]]}</accidental>`;
          if (p.trip) x += '<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>';
          const run = !c && runs.find(g => g.includes(j));
          if (run) for (let q = run.indexOf(j), l = 1; l <= lev(j); l++) {
            const a = q > 0 && lev(run[q - 1]) >= l, b = q < run.length - 1 && lev(run[q + 1]) >= l;
            x += `<beam number="${l}">${a && b ? 'continue' : b ? 'begin' : a ? 'end' : q ? 'backward hook' : 'forward hook'}</beam>`;
          }
          let nt = (tin ? '<tied type="stop"/>' : '') + (tout ? '<tied type="start"/>' : '');
          if (!c) {
            if (p.first && !p.pad) { const a = evs[i - 1]?.slur, b = e.slur && evs[i + 1]; if (a && !b) nt += '<slur number="1" type="stop"/>'; if (b && !a) nt += '<slur number="1" type="start"/>'; }
            if (g && g[0] === j) nt += '<tuplet type="start"/>'; if (g && g[g.length - 1] === j) nt += '<tuplet type="stop"/>';
            const ar = p.first ? (e.art || []) : [], r = ar.filter(a => AR[a]).map(a => `<${AR[a]}/>`).join('');
            if (r) nt += `<articulations>${r}</articulations>`; if (ar.includes('a@a')) nt += '<fermata type="upright"/>';
          }
          if (nt) x += `<notations>${nt}</notations>`;
          if (!c && p.first && e.ly) x += `<lyric><syllabic>${/-$/.test(e.ly) ? 'begin' : 'single'}</syllabic><text>${esc(e.ly.replace(/-$/, ''))}</text></lyric>`;
          x += '</note>';
        });
      });
      if (rep[m]?.e) x += '<barline location="right"><bar-style>light-heavy</bar-style><repeat direction="backward"/></barline>';
      else if (m === B.length - 1) x += '<barline location="right"><bar-style>light-heavy</bar-style></barline>';
      return x + '</measure>';
    }).join('\n');
    return `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">\n<score-partwise version="3.1"><work><work-title>${esc(sc.title || '')}</work-title></work><identification><creator type="composer">${esc(sc.composer || '')}</creator></identification><part-list>${n > 1 ? '<part-group number="1" type="start"><group-symbol>brace</group-symbol><group-barline>yes</group-barline></part-group>' : ''}${sc.clefs.map((_, i) => `<score-part id="P${i + 1}"><part-name>${n > 1 ? i + 1 + '. szólam' : 'Szólam'}</part-name></score-part>`).join('')}${n > 1 ? '<part-group number="1" type="stop"/>' : ''}</part-list>\n${sc.clefs.map((_, i) => `<part id="P${i + 1}">\n${part(i)}\n</part>`).join('\n')}\n</score-partwise>`;
  }

  const xml = svg => new XMLSerializer().serializeToString(svg);
  function raster(svg, box, scale, type) {
    return new Promise((ok, bad) => {
      const s = svg.cloneNode(true), [x, y, w, h] = box;
      s.setAttribute('viewBox', box.join(' ')); s.setAttribute('width', w * scale); s.setAttribute('height', h * scale);
      const im = new Image();
      im.onload = () => {
        const c = document.createElement('canvas'); c.width = Math.round(w * scale); c.height = Math.round(h * scale);
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
        c.toBlob(b => b ? ok({ blob: b, w: c.width, h: c.height }) : bad(new Error('A kép nem készült el.')), type, .93);
      };
      im.onerror = () => bad(new Error('A kép nem készült el.'));
      im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml(s));
    });
  }
  const PW = 800, PH = Math.round(800 * 297 / 210);
  function toSVG(sc) {
    const d = draw(sc, { W: PW }), bg = document.createElementNS(NS, 'rect');
    for (const [k, v] of [['width', d.W], ['height', d.H], ['fill', '#fff'], ['stroke', 'none']]) bg.setAttribute(k, v);
    d.svg.insertBefore(bg, d.svg.firstChild); return xml(d.svg);
  }
  async function toPNG(sc) { const d = draw(sc, { W: PW }); return (await raster(d.svg, [0, 0, d.W, d.H], Math.min(3, Math.sqrt(16e6 / d.W / d.H)), 'image/png')).blob; }
  async function toPDF(sc) {
    // ha a legszélesebb ütem tágítaná a lapot, az oldalmagasság vele nő, így marad A4 arányú
    let d = draw(sc, { W: PW, pageH: PH }), ph = PH;
    if (d.W > PW) { ph = Math.round(d.W * 297 / 210); d = draw(sc, { W: d.W, pageH: ph }); }
    const enc = new TextEncoder(), chunks = [], off = []; let len = 0;
    const add = b => { b = typeof b === 'string' ? enc.encode(b) : b; chunks.push(b); len += b.length; };
    const obj = (n, head, stream) => { off[n] = len; add(`${n} 0 obj\n${head}\n`); if (stream) { add('stream\n'); add(stream); add('\nendstream\n'); } add('endobj\n'); };
    add('%PDF-1.4\n');
    obj(1, '<</Type/Catalog/Pages 2 0 R>>');
    obj(2, `<</Type/Pages/Count ${d.pages}/Kids[${Array.from({ length: d.pages }, (_, i) => `${3 + i * 3} 0 R`).join(' ')}]>>`);
    for (let i = 0; i < d.pages; i++) {
      const im = await raster(d.svg, [0, i * ph, d.W, ph], 2400 / d.W, 'image/jpeg'), bytes = new Uint8Array(await im.blob.arrayBuffer()), n = 3 + i * 3;
      const cs = enc.encode('q 595.28 0 0 841.89 0 0 cm /I Do Q');
      obj(n, `<</Type/Page/Parent 2 0 R/MediaBox[0 0 595.28 841.89]/Contents ${n + 1} 0 R/Resources<</XObject<</I ${n + 2} 0 R>>>>>>`);
      obj(n + 1, `<</Length ${cs.length}>>`, cs);
      obj(n + 2, `<</Type/XObject/Subtype/Image/Width ${im.w}/Height ${im.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${bytes.length}>>`, bytes);
    }
    const at = len, N = off.length;
    add(`xref\n0 ${N}\n0000000000 65535 f \n${off.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size ${N}/Root 1 0 R>>\nstartxref\n${at}\n%%EOF`);
    return new Blob(chunks, { type: 'application/pdf' });
  }

  const blank = () => ({ v: 1, id: 'k' + Date.now().toString(36), title: '', composer: '', tempo: 100, time: [4, 4], key: 0, pickup: 0, clefs: ['treble'], parts: [[], [], []], rep: {}, chg: {} });
  /* Betöltött fájl ellenőrzése: csak ismert, érvényes mezők maradnak. */
  function clean(o) {
    if (!o || !Array.isArray(o.parts) || !Array.isArray(o.clefs)) throw new Error('Ez nem kottafájl.');
    const b = blank(), str = (s, n) => typeof s === 'string' ? s.slice(0, n) : '', int = (v, a, z, d) => Number.isInteger(v) && v >= a && v <= z ? v : d;
    b.title = str(o.title, 200); b.composer = str(o.composer, 200); b.tempo = int(o.tempo, 20, 300, 100); b.key = int(o.key, -7, 7, 0); b.pickup = int(o.pickup, 0, 1152, 0);
    b.pickup -= b.pickup % 12;
    if (Array.isArray(o.time) && int(o.time[0], 1, 16, 0) && [2, 4, 8].includes(o.time[1])) b.time = [o.time[0], o.time[1]];
    b.clefs = o.clefs.filter(c => CLEF[c]).slice(0, 3); if (!b.clefs.length) b.clefs = ['treble'];
    b.parts = [0, 1, 2].map(i => (Array.isArray(o.parts[i]) ? o.parts[i] : []).map(e => {
      if (!e || ![1, 2, 4, 8, 16, 32].includes(e.d)) return null;
      const r = { d: e.d }, k = (Array.isArray(e.k) ? e.k : []).filter(k => k && int(k.s, 0, 69, -1) >= 0 && int(k.a, -2, 2, 9) < 9).map(k => ({ s: k.s, a: k.a })).sort((a, b) => a.s - b.s);
      if (e.rest || !k.length) r.rest = true; else r.k = k;
      for (const f of ['trip', 'tie', 'slur', 'sep']) if (e[f]) r[f] = true;
      if (e.dot && e.d < 32) r.dot = true;
      const art = (Array.isArray(e.art) ? e.art : []).filter(a => ['a.', 'a-', 'a>', 'a^', 'a@a'].includes(a)); if (art.length) r.art = art;
      if (['pp', 'p', 'mp', 'mf', 'f', 'ff', 'sf'].includes(e.dyn)) r.dyn = e.dyn;
      if (str(e.ly, 60)) r.ly = str(e.ly, 60); if (str(e.ch, 30)) r.ch = str(e.ch, 30);
      return r;
    }).filter(Boolean));
    if (o.rep && typeof o.rep === 'object') for (const m in o.rep) if (/^\d{1,4}$/.test(m)) { const r = {}; if (o.rep[m]?.s) r.s = 1; if (o.rep[m]?.e) r.e = 1; if (r.s || r.e) b.rep[m] = r; }
    if (o.chg && typeof o.chg === 'object') for (const m in o.chg) if (/^[1-9]\d{0,3}$/.test(m)) { const c = o.chg[m] || {}, r = {}; if (Array.isArray(c.time) && int(c.time[0], 1, 16, 0) && [2, 4, 8].includes(c.time[1])) r.time = [c.time[0], c.time[1]]; if (int(c.key, -7, 7, 9) < 9) r.key = c.key; if (r.time || r.key != null) b.chg[m] = r; }
    if (typeof o.id === 'string' && /^k[a-z0-9]+$/.test(o.id)) b.id = o.id;
    return b;
  }
  return { Q, CLEF, LEN, SEL, timeAt, keyAt, ticks, beamRuns, full, cap, midi, keyAlt, spell, name, layout, draw, perform, toMidi, toMusicXML, toSVG, toPNG, toPDF, blank, clean };
})();
