/* 악보 그리기 (SVG). 음표: {p:미디 음, s:시작, d:길이} 단위는 16분음표 */
const PCN = 'FCGDAEB', LET = 'CDEFGAB', NAT = [0, 2, 4, 5, 7, 9, 11], SOL = { C: 'ド', D: 'レ', E: 'ミ', F: 'ファ', G: 'ソ', A: 'ラ', B: 'シ' }, ACC = { '-1': '♭', 0: '', 1: '♯', 2: '𝄪', '-2': '𝄫' };
function spell(p, f) { const pc = ((p % 12) + 12) % 12; for (let n = f - 3; n <= f + 8; n++) if (((n * 7) % 12 + 12) % 12 === pc) { const L = PCN[((n + 1) % 7 + 7) % 7], a = Math.floor((n + 1) / 7), st = LET.indexOf(L), o = Math.round((p - a - NAT[st]) / 12) - 1; return { L, a, st, o, D: o * 7 + st }; } }
const label = (p, f, m) => { const s = spell(p, f); return (m === 'abc' ? s.L : SOL[s.L]) + ACC[s.a]; };
const KEYN = (k) => { const n = k.f + (k.m ? 3 : 0), L = PCN[((n + 1) % 7 + 7) % 7], a = Math.floor((n + 1) / 7), H = { C: 'ハ', D: 'ニ', E: 'ホ', F: 'ヘ', G: 'ト', A: 'イ', B: 'ロ' }; return `${a < 0 ? '変' : a > 0 ? '嬰' : ''}${H[L]}${k.m ? '短調' : '長調'} (${L}${ACC[a]}${k.m ? 'm' : ''})`; };
/* 마디와 박에 맞춰 음표를 나눈다 */
function pieces(s, d, bar, rest) {
  const out = []; let left = d;
  while (left > 0) { const q = s % bar, room = Math.min(left, bar - q); let L = 1;
    for (const l of rest ? [16, 12, 8, 4, 2, 1] : [16, 12, 8, 6, 4, 3, 2, 1]) { if (l > room) continue; const mid = bar === 16 && q < 8 && q + l > 8;
      const ok = rest ? (l >= 12 ? q === 0 && l === bar : l === 8 ? q % 8 === 0 && bar === 16 : q % l === 0) : l === 16 ? q === 0 : l === 12 ? q % 4 === 0 : l === 8 ? q % 4 === 0 : l === 6 ? q % 4 === 0 || (q % 4 === 2 && !mid) : l === 4 ? q % 4 === 0 || (q % 4 === 2 && !mid) : l === 3 ? q % 4 < 2 : l === 2 ? q % 4 < 3 : true;
      if (ok) { L = l; break; } }
    out.push([s, L]); s += L; left -= L; }
  return out;
}
function barsOf(notes, bar, min) { const end = notes.reduce((m, n) => Math.max(m, n.s + n.d), 0); return Math.max(min || 1, Math.ceil(end / bar)); }
function symbols(notes, bar, key) {
  const nb = barsOf(notes, bar), B = Array.from({ length: nb }, () => []); let pos = 0; const put = (s, l, o) => B[Math.floor(s / bar)].push({ s, l, q: s % bar, ...o });
  const rests = (a, b) => { if (b > a) for (const [s, l] of pieces(a, b - a, bar, 1)) put(s, l, { rest: 1 }); };
  notes.forEach((n, i) => { rests(pos, n.s); const P = pieces(n.s, n.d, bar); P.forEach(([s, l], j) => put(s, l, { i, sp: spell(n.p, key.f), first: !j, tieIn: j > 0, tieOut: j < P.length - 1 })); pos = n.s + n.d; }); rests(pos, nb * bar);
  /* 임시표 */
  const base = {}; for (let k = 0; k < Math.abs(key.f); k++) base[key.f > 0 ? PCN[k] : PCN[6 - k]] = key.f > 0 ? 1 : -1;
  for (const b of B) { const st = {}; for (const y of b) { if (y.rest) continue; const id = y.sp.L + y.sp.o, cur = id in st ? st[id] : base[y.sp.L] || 0; if (y.sp.a !== cur && !y.tieIn) y.acc = y.sp.a; st[id] = y.sp.a; } }
  return B;
}
/* o: {w:너비, S:줄 간격, key, bar, names:'sol'|'abc'|'', edit, sel, title, print} */
function drawScore(notes, o) {
  const S = o.S || 7.5, K = 4 * S / 1000, W = o.w, bar = o.bar, key = o.key, B = symbols(notes, bar, key), g8 = notes.length && [...notes].map(n => n.p).sort((a, b) => a - b)[notes.length >> 1] < 58, bot = g8 ? 23 : 30, HW = GLY.black[1] * K, ly = notes.some(n => n.ly), r = x => Math.round(x * 100) / 100;
  const gl = (n, x, y, c = '') => `<path${c ? ` class="${c}"` : ''} transform="translate(${r(x)} ${r(y)}) scale(${K} ${-K})" d="${GLY[n][0]}"/>`, ink = 'var(--ink,#111)', fs = Math.max(S * 1.45, o.print ? 0 : 11);
  const adv = y => Math.max(S * ({ 1: 2.5, 2: 3, 3: 3.5, 4: 3.8, 6: 4.4, 8: 5, 12: 5.8, 16: 6.6 })[y.l], !y.rest && y.first ? (o.names ? fs * 2.05 : 0) : 0, y.ly ? fs * 1.5 : 0) + (y.acc !== undefined ? S * 1.15 : 0);
  for (const b of B) { for (const y of b) y.ly = !y.rest && y.first && notes[y.i].ly || ''; b.w = b.reduce((s, y) => s + adv(y), 0) + S * 1.8; }
  const kw = Math.abs(key.f) * S * .95, pre = f => S * 3.6 + kw + (kw ? S * .5 : 0) + (f ? S * 2.4 : 0), sys = []; let cur = [], cw = pre(1);
  B.forEach((b, i) => { if (cur.length && (cw + b.w > W - 2 || cur.length >= (o.maxBars || 4))) { sys.push(cur); cur = []; cw = pre(0); } cur.push(i); cw += b.w; }); sys.push(cur);
  const out = []; let carry = null;
  sys.forEach((L, si) => {
    const P0 = pre(!si), nat = L.reduce((s, i) => s + B[i].w, 0), av = W - 2 - P0, st = si === sys.length - 1 && nat * 1.35 < av ? 1.35 : av / nat; let x = P0, e = '', hit = '', top = 0, low = 4 * S; const place = [];
    for (const bi of L) { const b = B[bi]; let cx = x + S * .9 * Math.min(st, 1.5); const ex = b.w * st - S * 1.8 * Math.min(st, 1.5), tw = b.reduce((s, y) => s + adv(y), 0), k = ex / tw; for (const y of b) { const a = adv(y) * k; y.x0 = cx; y.w = a; y.x = cx + (y.acc !== undefined ? S * 1.15 : 0); if (!y.rest) { y.pos = y.sp.D - bot; y.y = 4 * S - y.pos * S / 2; } cx += a; place.push(y); } b.x = x; x += b.w * st; b.xe = x; }
    const right = x;
    /* 기둥과 꼬리 묶음 */
    for (const bi of L) { const b = B[bi]; let g = []; const flush = () => { if (g.length > 1) beam(g); else g.forEach(single); g = []; };
      const single = y => { const up = y.pos < 4; y.up = up; if (y.l === 16) return; const sx = up ? y.x + HW - S * .06 : y.x + S * .06, far = up ? Math.min(y.y - 3.5 * S, y.pos < -3 ? 2 * S : 1e9) : Math.max(y.y + 3.5 * S, y.pos > 11 ? 2 * S : -1e9); y.stem = [sx, y.y + (up ? -.17 : .17) * S, far]; if (y.l < 4) y.flag = (y.l === 1 ? 'f16' : 'f8') + (up ? 'u' : 'd'); };
      const beam = g => { const up = g.reduce((s, y) => s + y.pos, 0) / g.length < 4, sg = up ? -1 : 1, sx = y => up ? y.x + HW - S * .06 : y.x + S * .06, a = g[0], z = g[g.length - 1]; let sl = (z.y - a.y) / (sx(z) - sx(a)); const m = S / (sx(z) - sx(a)); sl = Math.max(-m, Math.min(m, sl * .5)); let c = up ? 1e9 : -1e9; for (const y of g) { const v = y.y + sg * 3.1 * S - sl * (sx(y) - sx(a)); c = up ? Math.min(c, v) : Math.max(c, v); } const at = y => c + sl * (sx(y) - sx(a)), T = S * .5, bm = (x1, x2, off) => { const f = x => c + sl * (x - sx(a)) - sg * off; e += `<path d="M${r(x1)} ${r(f(x1))}L${r(x2)} ${r(f(x2))}V${r(f(x2) - sg * T)}L${r(x1)} ${r(f(x1) - sg * T)}Z"/>`; };
        for (const y of g) { y.up = up; y.stem = [sx(y), y.y - sg * -.17 * S, at(y)]; } bm(sx(a) - S * .06, sx(z) + S * .06, 0); g.forEach((y, i) => { if (y.l !== 1) return; const n = g[i + 1], p = g[i - 1]; if (n && n.l === 1) bm(sx(y), sx(n), S * .75); else if (!(p && p.l === 1)) n ? bm(sx(y), sx(y) + S * 1.1, S * .75) : bm(sx(y) - S * 1.1, sx(y), S * .75); }); };
      for (const y of b) { if (y.rest || y.l >= 4) { flush(); if (!y.rest) single(y); continue; } if (g.length && Math.floor(g[0].q / 4) !== Math.floor(y.q / 4)) flush(); g.push(y); } flush(); }
    for (const y of place) {
      if (y.rest) { const X = y.x + y.w / 2 - S * .6, full = y.l === bar; if (full) e += gl('rw', B[Math.floor(y.s / bar)].x + (B[Math.floor(y.s / bar)].xe - B[Math.floor(y.s / bar)].x) / 2 - S * .6, S); else e += gl(y.l === 8 ? 'rh' : y.l === 4 ? 'rq' : y.l === 2 ? 'r8' : 'r16', y.l < 8 ? y.x : X, 2 * S); continue; }
      const cls = `n n${y.i}` + (o.edit && notes[y.i].c < .55 ? ' lo' : ''); let q = '';
      for (let p = -2; p >= y.pos; p -= 2) q += `<path class="ln" d="M${r(y.x - S * .4)} ${r(4 * S - p * S / 2)}h${r(HW + S * .8)}"/>`; for (let p = 10; p <= y.pos; p += 2) q += `<path class="ln" d="M${r(y.x - S * .4)} ${r(4 * S - p * S / 2)}h${r(HW + S * .8)}"/>`;
      if (y.acc !== undefined) q += gl(y.acc > 0 ? 'sharp' : y.acc < 0 ? 'flat' : 'nat', y.x - S * 1.15, y.y); q += gl(y.l === 16 ? 'whole' : y.l === 8 || y.l === 12 ? 'half' : 'black', y.x, y.y);
      if (y.stem) { q += `<path class="st" d="M${r(y.stem[0])} ${r(y.stem[1])}V${r(y.stem[2])}"/>`; top = Math.min(top, y.stem[2]); low = Math.max(low, y.stem[2]); } if (y.flag) q += gl(y.flag, y.stem[0] - S * .06, y.stem[2]);
      if ([3, 6, 12].includes(y.l)) q += `<circle cx="${r(y.x + HW + S * .55)}" cy="${r(y.y - (y.pos % 2 === 0 ? S / 2 : 0))}" r="${r(S * .2)}"/>`;
      top = Math.min(top, y.y - S * .6); low = Math.max(low, y.y + S * .7); e += `<g class="${cls}">${q}</g>`;
    }
    /* 붙임줄 */
    const arc = (x1, x2, y, up) => { const h = (up ? 1 : -1) * Math.min(S * 1.3, S * .5 + (x2 - x1) * .08), Y = y + (up ? .75 : -.75) * S; e += `<path d="M${r(x1)} ${r(Y)}Q${r((x1 + x2) / 2)} ${r(Y + h * 1.5)} ${r(x2)} ${r(Y)}Q${r((x1 + x2) / 2)} ${r(Y + h * 1.15)} ${r(x1)} ${r(Y)}Z"/>`; low = Math.max(low, up ? Y + h : 0); top = Math.min(top, up ? 0 : Y + h); };
    place.forEach((y, k) => { if (y.rest) return; if (y.tieIn && k === place.findIndex(z => !z.rest) && y.i === carry) arc(P0 - S * .8, y.x + HW * .3, y.y, y.up); if (y.tieOut) { const z = place[k + 1]; if (z && z.i === y.i) arc(y.x + HW * .7, z.x + HW * .3, y.y, y.up); else { arc(y.x + HW * .7, right + S * .1, y.y, y.up); } } }); const lastN = place[place.length - 1]; carry = lastN && lastN.tieOut ? lastN.i : null;
    let bl = ''; for (let i = 0; i < 5; i++) bl += `<path class="ln" d="M0 ${r(i * S)}H${r(right)}"/>`; bl += gl(g8 ? 'gclef8' : 'gclef', S * .4, 3 * S);
    const SP = [8, 5, 9, 6, 3, 7, 4], FP = [4, 7, 3, 6, 2, 5, 1]; for (let k = 0; k < Math.abs(key.f); k++) bl += gl(key.f > 0 ? 'sharp' : 'flat', S * 3.4 + k * S * .95, 4 * S - (key.f > 0 ? SP : FP)[k] * S / 2);
    if (!si) { const tx = S * 3.6 + kw + (kw ? S * .4 : 0); bl += gl(bar === 12 ? 't3' : 't4', tx, S) + gl('t4', tx, 3 * S); }
    L.forEach((bi) => { const last = bi === B.length - 1; bl += last ? `<path class="ln" d="M${r(B[bi].xe - S * .75)} 0V${4 * S}"/><path d="M${r(B[bi].xe - S * .5)} 0h${r(S * .5)}v${4 * S}h${r(-S * .5)}Z"/>` : `<path class="ln" d="M${r(B[bi].xe)} 0V${4 * S}"/>`; });
    let yb = low + fs * 1.15; if (o.names) { for (const y of place) if (!y.rest && y.first) bl += `<text class="nm n${y.i}" x="${r(y.x + HW / 2)}" y="${r(yb)}" font-size="${r(fs)}" text-anchor="middle">${label(notes[y.i].p, key.f, o.names)}</text>`; yb += fs * 1.3; }
    if (ly) { for (const y of place) if (y.ly) bl += `<text class="ly" x="${r(y.x + HW / 2)}" y="${r(yb)}" font-size="${r(fs * 1.08)}" text-anchor="middle">${y.ly.replace(/[<&]/g, c => c === '<' ? '&lt;' : '&amp;')}</text>`; yb += fs * 1.3; }
    let ch = ''; if (o.ch) { const L2 = o.cl, cb = Math.min(top, -S * 1.5) - S * .7, cf = Math.max(S * 1.7, o.print ? 0 : 13); for (const bi of L) for (let k = 0; k * L2 < bar; k++) { const ix = bi * (bar / L2) + k, c = o.ch[ix], at = bi * bar + k * L2, y0 = B[bi].find(y => y.s >= at && !(y.rest && y.l === bar)), X = k === 0 ? (B[bi][0].rest && B[bi][0].l === bar ? B[bi].x + S : B[bi][0].x) : y0 && y0.s === at ? y0.x : B[bi].x + (B[bi].xe - B[bi].x) * .52; ch += `<text class="chd" x="${r(X)}" y="${r(cb)}" font-size="${r(cf)}" font-weight="700">${c ? chName(c, key.f) : o.edit ? '–' : ''}</text>`; if (o.edit) ch += `<rect class="hit chh" data-ch="${ix}" x="${r(X - 6)}" y="${r(cb - cf * 1.25)}" width="${r(Math.max(44, cf * 2.6))}" height="${r(cf * 1.7)}"/>`; } top = cb - cf * .9; }
    top = Math.min(top - S * .8, -S * 1.9); const h = Math.max(yb - fs * .7, S * (g8 ? 7.2 : 6)) - top; let bg = '';
    if (o.edit) for (const y of place) if (!y.rest) { bg += `<rect class="bg b${y.i}" x="${r(y.x0 - 1)}" y="${r(top)}" width="${r(Math.max(y.w, HW + 4))}" height="${r(h)}" rx="5"/>`; hit += `<rect class="hit" data-n="${y.i}" x="${r(y.x0 - 1)}" y="${r(top)}" width="${r(y.w)}" height="${r(h)}"/>`; }
    out.push({ svg: bg + bl + e + hit + ch, top, h, bars: L });
  });
  return { sys: out, w: W, lh: S * (o.print ? 3.2 : 1.6), S };
}
const SCSS = '.ln{stroke:#111;stroke-width:1;fill:none}.st{stroke:#111;stroke-width:1.2;fill:none}text{font-family:"Hiragino Sans","Noto Sans JP","Noto Sans CJK JP","Noto Sans KR","Malgun Gothic",sans-serif;fill:#111}.nm{fill:#555}';
