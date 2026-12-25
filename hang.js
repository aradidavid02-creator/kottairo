/* hang.js – felismert hangokból kotta: tempó, ritmus, hangnem, két kéz. Nem tud a felületről.
   Bemenet: [{t, d, n, a}] = kezdet (mp), hossz (mp), MIDI-hang, erő. */
const Hang = (() => {
  const Q = 96, mean = a => a.reduce((x, y) => x + y, 0) / (a.length || 1);

  /* Bármilyen hanganyag → 22 050 Hz-es mono minta */
  async function resample(buf, from = 0, len = buf.duration - from) {
    const O = window.OfflineAudioContext || window.webkitOfflineAudioContext, c = new O(1, Math.max(1, Math.ceil(len * 22050)), 22050), s = c.createBufferSource();
    s.buffer = buf; s.connect(c.destination); s.start(0, from, len);
    const x = (await c.startRendering()).getChannelData(0); let m = 0; for (const v of x) m = Math.max(m, Math.abs(v));
    if (m > 1e-4) for (let i = 0; i < x.length; i++) x[i] *= .9 / m;
    return m < .003 ? null : x;
  }

  /* Felhangok és apró tüskék kiszűrése, közel egyszerre induló hangok összefogása */
  function clusters(ns, rel = .4) {
    const as = ns.map(n => n.a).sort((a, b) => a - b), max = as[Math.floor(as.length * .8)] || .01;
    ns = ns.filter(n => n.n >= 24 && n.n <= 107 && n.d > .085 && n.a > max * rel).sort((a, b) => a.t - b.t);
    ns = ns.filter(n => !ns.some(m => m !== n && m.t < n.t + .06 && m.t + m.d > n.t + .03 && n.a < m.a * ({ 12: .66, 19: .55, 24: .5, 28: .4, 31: .4, 36: .4 }[n.n - m.n] || 0)));
    const out = [];
    ns.forEach(n => { const c = out[out.length - 1]; if (c && n.t - c.t0 < .07) c.ns.push(n); else out.push({ t0: n.t, ns: [n] }); });
    out.forEach(c => { const w = c.ns.reduce((s, n) => s + n.a, 0); c.t = c.ns.reduce((s, n) => s + n.t * n.a, 0) / w; });
    return out;
  }

  /* Tempóbecslés: melyik ütéshossz többszörösei a hangok közti időközök */
  function tempo(cs) {
    if (cs.length < 3) return 100;
    let best = 100, top = -1e9;
    for (let b = 50; b <= 170; b++) {
      const B = 60 / b; let s = 0, w = 0;
      for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length && j < i + 9; j++) {
        const d = cs[j].t - cs[i].t; if (d > 3) break; const q = 1 / (1 + d), f = 2 * Math.PI * d / B;
        s += q * (Math.cos(f) + .6 * Math.cos(2 * f) + .3 * Math.cos(4 * f)); w += q;
      }
      s = s / (w || 1) - .5 * (Math.log2(b / 96) / .6) ** 2; if (s > top) { top = s; best = b; }
    }
    return best;
  }

  /* Rácsra igazítás: minden hangköz a legközelebbi egység, a tempó közben finoman követi a játékost */
  function grid(cs, bpm, unit, beat0) {
    const U = 60 / bpm * unit / Q, fixed = beat0 != null; let u = U, g = fixed ? beat0 : cs[0].t, p = 0;
    return cs.map((c, i) => {
      if (!i && !fixed) return { ...c, p: 0 };
      const n = Math.max(i || !fixed ? 0 : -1e3, Math.round((c.t - g) / u)), e = c.t - (g + n * u); p += n; g += n * u + e * (fixed ? .15 : .45);
      if (n && !fixed) u = Math.max(U * .8, Math.min(U * 1.25, u + .12 * e / n));
      return { ...c, p, u };
    });
  }

  function key(cs) {
    const h = Array(12).fill(0); cs.forEach(c => c.ns.forEach(n => (h[n.n % 12] += Math.min(1.5, n.d) * n.a)));
    const MA = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88], MI = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
    const cor = (p, k) => { const x = h.map((_, i) => h[(i + k) % 12]), a = mean(x), b = mean(p); let s = 0, u = 0, v = 0; x.forEach((q, i) => { s += (q - a) * (p[i] - b); u += (q - a) ** 2; v += (p[i] - b) ** 2; }); return s / Math.sqrt(u * v || 1); };
    const F = [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5]; let best = 0, top = -9;
    for (let k = 0; k < 12; k++) for (const [p, f] of [[MA, F[k]], [MI, F[(k + 3) % 12]]]) { const c = cor(p, k) - Math.abs(f) * .004; if (c > top) { top = c; best = f; } }
    return best;
  }

  /* Egy vonalrendszer hangjai: kezdetek, hosszak, köztük szünetek; ütésen átnyúló furcsa értékek átkötve */
  function staff(sc, list, unit, lead) {
    const out = [], full = Kotta.full(sc); let at = 0;
    const put = (len, k) => {
      const parts = [];
      while (len > 0) { // előbb ütemhatárnál, aztán ha nem egyszerű érték, a következő ütésnél vág
        const bar = full - at % full; let n = Math.min(len, bar); const beat = sc.time[1] === 8 && sc.time[0] % 3 === 0 ? 144 : 384 / sc.time[1];
        const off = at % full % beat, simple = Kotta.LEN.some(l => l[0] === n);
        if (off && n > beat - off && (!simple || n > beat)) n = beat - off;
        else if (!simple) n = Kotta.LEN.find(l => l[0] < n)[0];
        parts.push(n); at += n; len -= n;
      }
      // átkötött, egyben is leírható darabok összevonása (az ütemvonalnál a kottamotor úgyis vág)
      parts.forEach((n, i) => { const L = Kotta.LEN.find(l => l[0] === n), e = { d: L[1] }; if (L[2]) e.dot = true; if (k) { e.k = k.map(q => ({ ...q })); if (i < parts.length - 1) e.tie = true; } else e.rest = true; out.push(e); });
    };
    list.forEach((c, i) => {
      const s = c.p * unit + lead, nx = list[i + 1] ? list[i + 1].p * unit + lead : 1e9;
      if (s > at) put(s - at);
      let len = Math.max(1, Math.round(Math.max(...c.ns.map(n => n.t + n.d - c.t)) / c.u)) * unit;
      // rövid résekből ne legyen szünet: legato a következő hangig
      if (s + len > nx || nx - s - len <= Math.max(unit, (nx - s) * .34)) len = nx < 1e9 ? nx - s : len;
      if (nx === 1e9) { const b = Kotta.LEN.map(l => l[0]).filter(v => v <= 384 && !Kotta.LEN.find(l => l[0] === v)[2]); len = b.reduce((x, y) => Math.abs(y - len) < Math.abs(x - len) ? y : x); len = Math.max(unit, Math.min(len, full - s % full)); }
      const ks = [...new Set(c.ns.map(n => n.n))].sort((a, b) => a - b).map(n => Kotta.spell(sc, n));
      put(len, ks);
    });
    return out;
  }

  /* Érzékenység 1–5 → a felismerő kezdetküszöbe és a legkisebb relatív hangerő */
  const LEVELS = [null, [.8, .55], [.73, .48], [.66, .4], [.5, .3], [.35, .2]];

  /* o: {rel, bpm, time, unit, mode: auto|melody|piano, lead (tick), beat0} */
  function toScore(notes, o) {
    let cs = clusters(notes, o.rel); 
    // a darab utáni magányos neszek (pedál, billentyű) nem hangok
    for (let i = cs.length - 1; i > 1 && Math.max(...cs[i].ns.map(n => n.d)) < .3; i--) if (cs[i].t - cs[i - 1].t > 1) { cs = cs.slice(0, i); break; }
    if (!cs.length) return null;
    const bpm = o.bpm || tempo(cs);
    const poly = cs.filter(c => new Set(c.ns.map(n => n.n)).size > 1).length / cs.length, mode = o.mode && o.mode !== 'auto' ? o.mode : poly > .15 ? 'piano' : 'melody';
    if (mode === 'melody') {
      cs.forEach(c => { const m = Math.max(...c.ns.map(n => n.a)); c.ns = [c.ns.filter(n => n.a > m * .6).sort((a, b) => b.n - a.n)[0]]; });
    }
    let g = grid(cs, bpm, o.unit, o.beat0); g.forEach(c => (c.u = c.u || 60 / bpm * o.unit / Q));
    const m = []; g.forEach(c => { const l = m[m.length - 1]; if (l && l.p === c.p) l.ns = mode === 'melody' ? [l.ns[0].a >= c.ns[0].a ? l.ns[0] : c.ns[0]] : l.ns.concat(c.ns); else m.push({ ...c }); }); g = m;
    const sc = Kotta.blank(); sc.time = [...o.time]; sc.tempo = Math.round(bpm); sc.key = key(cs);
    const full = Kotta.full(sc), p0 = g[0].p * o.unit;
    const lead = o.lead != null ? o.lead : o.beat0 != null ? ((p0 % full) + full) % full : 0;
    const start = g[0].p; g.forEach(c => (c.p -= start));
    if (mode === 'piano') {
      sc.clefs = ['treble', 'bass'];
      [n => n.n >= 60, n => n.n < 60].forEach((f, st) => (sc.parts[st] = staff(sc, g.map(c => ({ ...c, ns: c.ns.filter(f) })).filter(c => c.ns.length), o.unit, lead)));
    } else {
      const med = g.map(c => c.ns[0].n).sort((a, b) => a - b)[g.length >> 1]; sc.clefs = [med < 57 ? 'bass' : 'treble'];
      sc.parts[0] = staff(sc, g, o.unit, lead);
    }
    return { score: sc, bpm: Math.round(bpm), mode, lead };
  }
  return { LEVELS, resample, toScore, clusters, tempo, key };
})();
