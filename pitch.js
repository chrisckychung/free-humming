/* 허밍 → 음표. 화면과 따로 도는 계산 (Web Worker / Node 겸용) */
(function (G) {
  const SR = 16000, HOP = 160, WIN = 480, FS = HOP / SR; /* 10ms 간격 */
  /* 16kHz로 줄이기 (창함수 sinc) */
  function resample(x, from) {
    if (from === SR) return Float32Array.from(x);
    const r = from / SR, n = Math.floor(x.length / r), out = new Float32Array(n), fc = Math.min(1, 1 / r) * .92, half = Math.ceil(12 * Math.max(1, r)), Q = 32, tab = [];
    for (let q = 0; q < Q; q++) { const w = new Float32Array(half * 2); let s = 0; for (let k = 0; k < half * 2; k++) { const t = k - half + 1 - q / Q, a = Math.PI * t * fc, v = (Math.abs(a) < 1e-9 ? 1 : Math.sin(a) / a) * (Math.abs(t) < half ? .5 + .5 * Math.cos(Math.PI * t / half) : 0); w[k] = v; s += v; } for (let k = 0; k < w.length; k++) w[k] /= s; tab.push(w); }
    for (let i = 0; i < n; i++) { let p = i * r, a = Math.floor(p), q = Math.round((p - a) * Q); if (q === Q) { q = 0; a++; } const w = tab[q]; let s = 0; for (let k = 0, j = a - half + 1; k < w.length; k++, j++) if (j >= 0 && j < x.length) s += x[j] * w[k]; out[i] = s; }
    return out;
  }
  const f2m = f => 69 + 12 * Math.log2(f / 440);
  /* 프레임마다 후보 음 높이를 뽑고(YIN), 앞뒤가 자연스럽게 이어지는 길을 고른다 */
  function track(x, onp) {
    const lo = 65, hi = 1050, L1 = Math.floor(SR / hi), L2 = Math.ceil(SR / lo), nf = Math.max(0, Math.floor((x.length - WIN - L2) / HOP)), rms = new Float32Array(nf), C = new Array(nf), d = new Float32Array(L2 + 2);
    /* 저음 웅웅거림 제거 */
    const y = new Float32Array(x.length); { let a = 0, b = 0, px = 0, py = 0, qx = 0; const k = .972; for (let i = 0; i < x.length; i++) { a = k * (a + x[i] - px); px = x[i]; b = k * (b + a - qx); qx = a; y[i] = b; } }
    for (let i = 0; i < nf; i++) { const o = i * HOP + (L2 >> 1); let s = 0; for (let j = 0; j < WIN; j++) s += y[o + j] * y[o + j]; rms[i] = Math.sqrt(s / WIN); }
    const so = Float32Array.from(rms).sort(), floor = Math.max(so[Math.floor(nf * .08)] || 0, 1e-5), top = so[Math.floor(nf * .95)] || 1e-5, gate = Math.max(top * .045, Math.min(floor * 2.2, top * .25), 4e-4);
    for (let i = 0; i < nf; i++) {
      if (onp && i % 400 === 0) onp(i / nf);
      if (rms[i] < gate) { C[i] = []; continue; }
      const o = i * HOP; let cum = 0; d[0] = 1;
      for (let l = 1; l <= L2 + 1; l++) { let s = 0; const st = o + ((L2 - l) >> 1); for (let j = 0; j < WIN; j++) { const e = y[st + j] - y[st + j + l]; s += e * e; } cum += s; d[l] = cum ? s * l / cum : 1; }
      const c = []; for (let l = L1; l <= L2; l++) if (d[l] < d[l - 1] && d[l] <= d[l + 1] && d[l] < .55) { const a = d[l - 1], b = d[l], e = d[l + 1], q = a - 2 * b + e, sh = q ? .5 * (a - e) / q : 0; c.push([f2m(SR / (l + sh)), b - .25 * (a - e) * sh]); }
      /* 주기의 배수도 후보로 잡히므로 짧은 주기를 조금 선호 */
      c.sort((p, q) => p[1] + (72 - p[0]) * .0045 - q[1] - (72 - q[0]) * .0045); C[i] = c.slice(0, 5).map(p => [p[0], Math.max(0, p[1])]);
    }
    const UV = .42, sw = .55; let prev = [[NaN, 0, -1]]; const back = [];
    for (let i = 0; i < nf; i++) {
      const cur = [[NaN, UV * (rms[i] < gate ? .2 : 1), -1], ...C[i].map(p => [p[0], p[1] + (72 - p[0]) * .0045 + .16, -1])];
      for (const s of cur) { let best = 1e9, bi = 0; for (let k = 0; k < prev.length; k++) { const p = prev[k], pv = p[0] === p[0], sv = s[0] === s[0]; let t = pv !== sv ? sw * .6 : pv ? Math.min(Math.abs(p[0] - s[0]) * .22, 1.3) : 0; if (p[1] + t < best) { best = p[1] + t; bi = k; } } s[1] += best; s[2] = bi; }
      back.push(cur); prev = cur;
    }
    const f = new Float32Array(nf).fill(NaN), q = new Float32Array(nf); if (nf) { let k = 0; prev.forEach((s, i) => { if (s[1] < prev[k][1]) k = i; }); for (let i = nf - 1; i >= 0; i--) { const s = back[i][k]; f[i] = s[0]; if (s[0] === s[0]) { const c = C[i].find(p => p[0] === s[0]); q[i] = c ? 1 - c[1] : 0; } k = s[2]; } }
    return { f, rms, q, gate, top };
  }
  const med = a => { const b = [...a].sort((p, q) => p - q); return b.length ? b[b.length >> 1] : NaN; };
  /* 음표 나누기 */
  function segment(T, opt = {}) {
    const { f, rms, q, gate } = T, n = f.length, g = Float32Array.from(f), db = new Float32Array(n), at = i => i * FS + (WIN / 2 + 123) / SR;
    for (let i = 0; i < n; i++) { const w = []; for (let j = Math.max(0, i - 2); j <= Math.min(n - 1, i + 2); j++) if (f[j] === f[j]) w.push(f[j]); if (f[i] === f[i]) g[i] = med(w); const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1); db[i] = 20 * Math.log10((rms[a] + rms[i] + rms[b]) / 3 + 1e-7); }
    /* 소리가 이어진 구간 */
    let R = []; for (let i = 0; i < n;) { if (g[i] !== g[i]) { i++; continue; } let j = i; while (j < n && g[j] === g[j]) j++; R.push([i, j]); i = j; } R = R.filter(r => r[1] - r[0] >= 5);
    if (!R.length) return { notes: [], tune: 0 };
    /* 전체적으로 높거나 낮게 부른 만큼 맞추기: 멈춰 있는 부분만 사용 */
    let sx = 0, sy = 0; for (const [a, b] of R) for (let i = a + 4; i < b - 4; i++) { const v = Math.abs(g[i + 4] - g[i - 4]); if (v < .35) { const t = 2 * Math.PI * g[i], w = q[i]; sx += Math.cos(t) * w; sy += Math.sin(t) * w; } }
    const tune = sx || sy ? Math.atan2(sy, sx) / 2 / Math.PI : 0, P = opt.sw || 9, out = [];
    for (const [a, b] of R) {
      let lo = 1e9, hi = -1e9; for (let i = a; i < b; i++) { lo = Math.min(lo, g[i]); hi = Math.max(hi, g[i]); } lo = Math.floor(lo - tune); hi = Math.ceil(hi - tune); const K = hi - lo + 1, bk = []; let pr = new Float64Array(K);
      for (let i = a; i < b; i++) { let mi = 0; for (let k = 1; k < K; k++) if (pr[k] < pr[mi]) mi = k; const cu = new Float64Array(K), fr = new Int16Array(K), v = Math.abs((g[Math.min(b - 1, i + 3)] - g[Math.max(a, i - 3)])), wt = v > .8 ? .35 : 1; for (let k = 0; k < K; k++) { const e = Math.abs(g[i] - tune - lo - k), c = Math.min(e * e, 2.5) * wt; if (pr[mi] + P < pr[k]) { cu[k] = pr[mi] + P + c; fr[k] = mi; } else { cu[k] = pr[k] + c; fr[k] = k; } } bk.push(fr); pr = cu; }
      let k = 0; for (let j = 1; j < K; j++) if (pr[j] < pr[k]) k = j; const lab = new Int16Array(b - a); for (let i = b - a - 1; i >= 0; i--) { lab[i] = k + lo; k = bk[i][k]; }
      const S = []; for (let i = 0; i < lab.length;) { let j = i; while (j < lab.length && lab[j] === lab[i]) j++; S.push([a + i, a + j, lab[i]]); i = j; }
      /* 같은 음을 다시 친 곳: 소리가 잠깐 꺼졌다 커지는 곳에서 나누기 */
      for (const [s, e, p] of S) { let st = s; const cut = []; for (let i = s + 5; i < e - 5; i++) { if (db[i] > db[i - 1] || db[i] > db[i + 1]) continue; let l = -999, r = -999; for (let j = Math.max(st, i - 22); j < i; j++) l = Math.max(l, db[j]); for (let j = i + 1; j <= Math.min(e - 1, i + 14); j++) r = Math.max(r, db[j]); const dep = Math.min(l, r) - db[i]; if (dep > (opt.dip || 5) && r - db[i] > (opt.rise || 6)) { let m = i; while (m < e - 5 && db[m + 1] - db[i] < 2) m++; if (m - st >= 7) { cut.push(m); st = m; i = m + 5; } } } let c0 = s; for (const c of [...cut, e]) { out.push({ a: c0, b: c, p }); c0 = c; } }
    }
    /* 너무 짧은 조각 정리 */
    const mn = opt.min || 8; let N = []; for (let i = 0; i < out.length; i++) { const o = out[i], len = o.b - o.a; if (len < mn) { const nx = out[i + 1], pv = N[N.length - 1], jn = nx && nx.a - o.b < 2, jp = pv && o.a - pv.b < 2; if (jn && (!jp || nx.b - nx.a >= mn)) { nx.a = o.a; nx.slide = 1; continue; } if (jp) { pv.b = o.b; continue; } if (len < 6) continue; } N.push(o); }
    N = N.filter(o => { let m = 0; for (let i = o.a; i < o.b; i++) m = Math.max(m, rms[i]); return m > gate * 1.25; });
    const notes = N.map(o => { const w = Math.max(1, Math.floor((o.b - o.a) * .2)), v = [], Q = []; for (let i = o.a + w; i < o.b - (w >> 1); i++) { v.push(g[i] - tune); Q.push(q[i]); } const m = v.length ? med(v) : o.p, p = Math.abs(m - o.p) < 1.2 ? Math.round(m) : o.p, dev = Math.abs(m - p), qq = Q.reduce((s, x) => s + x, 0) / (Q.length || 1); let mx = 0; for (let i = o.a; i < o.b; i++) mx = Math.max(mx, rms[i]);
      return { t: at(o.a), e: at(o.b), p, x: +m.toFixed(2), c: +Math.max(0, Math.min(1, (1 - Math.max(0, dev - .18) * 2) * Math.min(1, qq * 1.1) * Math.min(1, (o.b - o.a) / 10))).toFixed(2), v: mx }; });
    /* 혼자 한두 옥타브 튀는 짧은 음 바로잡기 */
    for (let i = 0; i < notes.length; i++) { const w = notes.slice(Math.max(0, i - 4), i + 5).filter((_, j, a) => a.length > 3).map(o => o.p); if (w.length < 4) continue; const m = med(w), o = notes[i]; for (const s of [12, -12]) if (Math.abs(o.p - m) > 10 && Math.abs(o.p + s - m) < 5 && o.e - o.t < .35) { o.p += s; o.c = Math.min(o.c, .4); } }
    /* 음에 들어가며 살짝 미끄러진 반음 조각은 뒤 음에 붙이기 */
    for (let i = notes.length - 2; i >= 0; i--) { const o = notes[i], x = notes[i + 1]; if (o.e - o.t < .17 && x.t - o.e < .03 && Math.abs(o.p - x.p) === 1 && x.e - x.t > (o.e - o.t) * 1.8) { x.t = o.t; notes.splice(i, 1); } }
    return { notes, tune };
  }
  /* 부르면서 두드린 순간으로 음을 나누기. taps: 녹음 시작부터의 초 */
  function tapped(T, taps, S) {
    const { f, rms, q, gate } = T, n = f.length, ix = t => Math.round((t - (WIN / 2 + 123) / SR) / FS), at = i => i * FS + (WIN / 2 + 123) / SR, out = []; const P = taps.filter((t, i) => !i || t - taps[i - 1] > .09);
    P.forEach((t, k) => {
      const near = S.notes.reduce((b, o) => Math.abs(o.t - t) < Math.abs(b - t) ? o.t : b, -9), st = Math.abs(near - t) < .13 ? near : t, nx = P[k + 1], a = Math.max(0, ix(t) - 2), b = Math.min(n, nx === undefined ? n : ix(nx) - 2); let last = -1, gap = 0; const V = [];
      for (let i = a; i < b; i++) { if (f[i] === f[i] && rms[i] > gate) { V.push([i, f[i], q[i]]); last = i; gap = 0; } else if (nx === undefined && V.length > 5 && ++gap > 25) break; }
      if (V.length < 5) return; const c = V.slice(Math.floor(V.length * .22), Math.max(5, Math.ceil(V.length * .9))).map(v => v[1] - S.tune), m = med(c), p = Math.round(m), dev = Math.abs(m - p); out.push({ t: st, e: Math.max(st + .08, at(last)), p, x: +m.toFixed(2), c: +Math.max(0, Math.min(1, 1 - Math.max(0, dev - .2) * 2)).toFixed(2), v: 0 });
    });
    for (let i = 0; i < out.length - 1; i++) out[i].e = Math.min(out[i].e, out[i + 1].t - .01); return out;
  }
  /* 두드린 간격이 고르면 박자로 읽는다. hold: 길게 끄는 음에서도 박자마다 두드린 경우 */
  function pulse(taps, N, o) {
    const P = [...taps].filter((t, i) => !i || t - taps[i - 1] > .09); if (P.length < 7 || !N.length) return null; const io = P.slice(1).map((t, i) => t - P[i]), m = med(io), r = io.map(v => v / m), k = r.map(v => Math.max(1, Math.round(v))); if (m < .3 || m > 1.4 || r.some((v, i) => v < .52 || Math.abs(v - k[i]) > .46) || r.filter((v, i) => Math.abs(v - k[i]) > .3).length > r.length * .25 || k.some(v => v > 4)) return null;
    let bpm = 60 / m; if (o.bpm && Math.abs(bpm / o.bpm - 1) < .06) bpm = o.bpm; const near = P.map(t => N.reduce((b, n) => Math.abs(n.t - t) < Math.abs(b) ? n.t - t : b, 9)).filter(d => Math.abs(d) < .2), lag = near.length > 2 ? med(near) : 0, nb = (o.bar || 16) / 4, B = [0]; k.forEach((v, i) => B.push(B[i] + v)); const Z = P.map((_, i) => { const a = Math.max(0, i - 3), b = Math.min(P.length, i + 4), n = b - a; let sx = 0, sy = 0, xx = 0, xy = 0; for (let j = a; j < b; j++) { sx += B[j]; sy += P[j]; xx += B[j] * B[j]; xy += B[j] * P[j]; } const w = (n * xy - sx * sy) / (n * xx - sx * sx); return (sy - w * sx) / n + w * B[i]; }); if (P.some((t, i) => Math.abs(t - Z[i]) > .3 * m)) return null; for (let i = 0; i < P.length; i++) P[i] = Z[i];
    const first = o.bpm ? ((Math.round((P[0] - (o.t0 || 0)) * o.bpm / 60) % nb) + nb) % nb : 0, warp = t => { let i = 0; while (i < P.length - 2 && t >= P[i + 1] + lag) i++; const u = (t - P[i] - lag) / (P[i + 1] - P[i]); return (first + (t < P[0] + lag ? (t - P[0] - lag) / m : t > P[P.length - 1] + lag ? B[B.length - 1] + (t - P[P.length - 1] - lag) / m : B[i] + u * (B[i + 1] - B[i]))) * 60 / bpm; };
    return { bpm: Math.round(bpm), hold: k.every(v => v === 1), warp };
  }
  /* 끄는 음이 화면 두드리는 소리 때문에 나뉜 곳 잇기: 목소리가 실제로 줄지 않았으면 같은 음이다 */
  function rejoin(T, N, taps) {
    const { f, rms } = T, ix = t => Math.max(0, Math.min(f.length - 1, Math.round((t - (WIN / 2 + 123) / SR) / FS))), lv = (a, b) => med([...rms.slice(a, Math.max(a + 1, b))]), out = [];
    for (const n of N) { const v = out[out.length - 1]; if (v && v.p === n.p && n.t - v.e < .14 && taps.some(t => Math.abs(t - n.t) < .16)) { const a = ix(v.t), b = ix(v.e), c = ix(n.t), d = ix(n.e), L = Math.min(lv(a + 2, b - 2), lv(c + 4, d - 2)); let m = 1e9; for (let i = Math.max(a, b - 10); i <= Math.min(d, c + 2); i++) m = Math.min(m, rms[i]); if (20 * Math.log10((L + 1e-7) / (m + 1e-7)) < RJ) { v.e = n.e; v.c = Math.max(v.c, n.c); continue; } } out.push({ ...n }); }
    return out;
  }
  let RJ = 5;
  /* 입으로 낸 드럼: 둠(k) 탁(s) 츠(h) */
  function beat(x, sr, o) {
    const y = resample(x, sr), H = 80, n = Math.floor((y.length - 320) / H), E = new Float32Array(Math.max(n, 0)), g = 60 / o.bpm / 4, L = o.bar * (o.bars || 2); for (let i = 0; i < n; i++) { let s = 0; for (let j = 0; j < 160; j++) s += y[i * H + j] ** 2; E[i] = 10 * Math.log10(s / 160 + 1e-9); }
    const so = Float32Array.from(E).sort(), fl = so[Math.floor(n * .15)] || -90, top = so[Math.floor(n * .99)] || -90, hit = []; if (top - fl < 12) return { k: [], s: [], h: [], n: 0 };
    for (let i = 3; i < n - 2; i++) { if (E[i] < Math.max(fl + 9, top - 34) || E[i] < E[i - 1] || E[i] < E[i + 1]) continue; let mn = 0; for (let j = Math.max(0, i - 14); j < i; j++) mn = Math.min(mn, E[j]); if (E[i] - mn < 7) continue; let a = i; while (a > 0 && E[a - 1] > mn + (E[i] - mn) * .35 && i - a < 12) a--; const t = a * H / SR; if (hit.length && t - hit[hit.length - 1].t < .075) continue;
      const u = Math.max(1, Math.floor(t * SR)), w = Math.min(y.length - 1, u + 880); let z = 0, lo = 0, tot = 0, l1 = 0, l2 = 0; for (let j = u; j < w; j++) { if ((y[j] >= 0) !== (y[j - 1] >= 0)) z++; l1 += .11 * (y[j] - l1); l2 += .11 * (l1 - l2); lo += l2 * l2; tot += y[j] * y[j]; } const zc = z / (w - u) * SR / 2, lr = lo / (tot + 1e-12); hit.push({ t, z: zc, l: lr, d: zc > 4200 && lr < .12 ? 'h' : lr > .42 || zc < 700 ? 'k' : 's' }); }
    let best = [1e9, 0]; for (let ms = -40; ms <= 240; ms += 10) { let c = Math.abs(ms - 60) / 900; for (const e of hit) { const p = (e.t - o.t0 - ms / 1000) / g, d = p - Math.round(p); c += d * d * 4 + (Math.round(p) % 2 ? .12 : 0); } if (c < best[0]) best = [c, ms / 1000]; }
    const R = { k: [], s: [], h: [], n: hit.length, hit }; for (const e of hit) { const p = Math.round((e.t - o.t0 - best[1]) / g); if (p < 0 || p >= L) continue; if (!R[e.d].includes(p)) R[e.d].push(p); } return R;
  }
  /* 빠르기 찾기 */
  const TP = [.3, .8, .6];
  function tempo(N, mid) {
    if (N.length < 4) return 90; const on = N.map(o => o.t), L = [];
    for (let b = 60; b <= 168; b++) { const g = 60 / b / 2; let sc = 0, w = 0; for (let i = 1; i < on.length; i++) for (let j = i - 1; j >= Math.max(0, i - 4); j--) { const d = on[i] - on[j]; if (d > 4) continue; const r = d / g, k = Math.max(1, Math.round(r)), e = Math.abs(r - k) * g / .06, ww = 1 / (i - j); sc += (Math.min(e * e, 4) + (k % 2 ? TP[0] : k % 4 ? TP[0] * .3 : 0)) * ww; w += ww; } const l = Math.log2(b / (mid || 92)); L.push([sc / (w || 1) + TP[1] * l * l, b]); }
    const C = L.filter((x, i) => (!i || x[0] <= L[i - 1][0]) && (i === L.length - 1 || x[0] < L[i + 1][0])).sort((x, y) => x[0] - y[0]).slice(0, 7); let best = [1e9, 90];
    for (const [, c] of C) for (const b of [c - 1, c, c + 1]) { const l = Math.log2(b / (mid || 92)), q = quantize(N, { bpm: b, free: 1, sg: .055 }), v = q.cost / N.length + TP[2] * l * l; if (v < best[0]) best = [v, b]; }
    return best[1];
  }
  /* 박자 칸(16분음표)에 맞추기. o: {bpm, t0, free, grid} */
  function quantize(N, o) {
    if (!N.length) return { notes: [], off: 0, cost: 0 };
    const g = 60 / o.bpm / 4, on = N.map(a => a.t - (o.t0 || 0)), grid = o.grid || 1, pen = k => k % 4 === 0 ? 0 : k % 2 === 0 ? .12 : .75, sg = o.sg || Math.max(.045, g * .33);
    const run = off => { let D = null, tr = []; const base = on.map(t => (t - off) / g); let drift = 0;
      for (let i = 0; i < on.length; i++) { const c = Math.round(base[i] - drift), L = []; for (let k = c - 3 - (grid === 4); k <= c + 3 + (grid === 4); k++) { if (k % grid) continue; const e = (base[i] - drift - k) * g / sg, own = Math.min(e * e, 12) + pen(((k % 4) + 4) % 4); let bs = i ? 1e9 : 0, bi = -1; if (i) for (let j = 0; j < D.length; j++) { const [pk, ps] = D[j]; if (pk >= k) continue; const iv = (on[i] - on[i - 1]) / g, dv = (iv - (k - pk)) * g / (sg * 1.6), s = ps + Math.min(dv * dv, 6) * .5; if (s < bs) { bs = s; bi = j; } } if (bs < 1e8) L.push([k, bs + own, bi]); }
        if (!L.length) { const mx = Math.max(...D.map(d => d[0])); L.push([Math.ceil((mx + 1) / grid) * grid, Math.min(...D.map(d => d[1])) + 15, D.findIndex(d => d[0] === mx)]); }
        tr.push(L); D = L; if (o.free) { let m = L[0]; for (const l of L) if (l[1] < m[1]) m = l; const er = base[i] - drift - m[0]; if (Math.abs(er) < 1.2) drift += er * (grid === 4 ? .6 : .3); } }
      let k = 0; D.forEach((d, i) => { if (d[1] < D[k][1]) k = i; }); const cost = D[k][1], pos = []; for (let i = on.length - 1; i >= 0; i--) { pos[i] = tr[i][k][0]; k = tr[i][k][2]; } return { cost, pos }; };
    let best = null, bo = 0; if (o.free) { for (let s = 0; s < 8; s++) { const off = on[0] - s * g * .5 + 0, r = run(off); r.cost += (s ? .3 : 0); if (!best || r.cost < best.cost) { best = r; bo = off; } } const sh = Math.floor(best.pos[0] / 4) * 4; best.pos = best.pos.map(p => p - sh); bo += sh * g; }
    else for (let ms = -60; ms <= 240; ms += 15) { const r = run(ms / 1000); r.cost += Math.abs(ms - 60) / 260; if (!best || r.cost < best.cost) { best = r; bo = ms / 1000; } }
    let P = best.pos; const mn = Math.min(...P); if (mn < 0) { const bar = o.bar || 16, s = Math.ceil(-mn / bar) * bar; if (-mn <= 2 && !o.free) P = P.map((p, i) => i ? p : Math.max(0, p)); else P = P.map(p => p + s); for (let i = 1; i < P.length; i++) if (P[i] <= P[i - 1]) P[i] = P[i - 1] + 1; }
    const notes = N.map((a, i) => { const nx = P[i + 1], end = P[i] + (a.e - a.t) / g; let d; if (nx !== undefined) { const gap = nx - end; d = gap < 2.2 || gap * g < .22 || (end - P[i] > 4.3 && gap < 3.8 && nx % 4 === 0) ? nx - P[i] : Math.max(1, Math.round(end - P[i])); if (d !== nx - P[i] && d > 1) d = Math.max(2, Math.round(d / 2) * 2); d = Math.min(d, nx - P[i]); } else d = Math.max(2, Math.round((end - P[i]) / 2) * 2); return { p: a.p, s: P[i], d, c: a.c, x: a.x === undefined ? undefined : +(a.x - a.p).toFixed(2) }; });
    return { notes, off: bo, cost: best.cost };
  }
  /* 조 찾기. 반환 {f: 올림표 수(-는 내림표), m: 단조면 1} */
  function findKey(notes) {
    const MA = [5, 2, 3.5, 2, 4.5, 4, 2, 4.5, 2, 3.5, 1.5, 4], MI = [5, 2, 3.5, 4.5, 2, 4, 2, 4.5, 3.5, 2, 1.5, 4], h = new Array(12).fill(0); if (!notes.length) return { f: 0, m: 0 }; let T = 0;
    for (const n of notes) { const w = Math.min(n.d, 8) * (n.s % 16 === 0 ? 1.3 : 1); h[n.p % 12] += w; T += w; }
    const cor = (a, b) => { const ma = a.reduce((s, x) => s + x) / 12, mb = b.reduce((s, x) => s + x) / 12; let u = 0, v = 0, w = 0; for (let i = 0; i < 12; i++) { u += (a[i] - ma) * (b[i] - mb); v += (a[i] - ma) ** 2; w += (b[i] - mb) ** 2; } return u / Math.sqrt(v * w || 1); }, first = notes[0].p % 12, last = notes[notes.length - 1].p % 12; let best = [-9];
    for (let t = 0; t < 12; t++) for (const m of [0, 1]) { const pr = m ? MI : MA, sc = m ? [0, 2, 3, 5, 7, 8, 10, 11] : [0, 2, 4, 5, 7, 9, 11], rel = i => (i - t + 12) % 12; let ins = 0; for (let i = 0; i < 12; i++) if (sc.includes(rel(i))) ins += h[i]; const r = cor(h, h.map((_, i) => pr[rel(i)])) + .5 * (ins / T - 1) + (last === t ? .1 : m ? -.1 : 0) + ([0, m ? 3 : 4, 7].includes(rel(first)) ? .1 : 0) - (m ? .05 : 0); if (r > best[0]) best = [r, t, m]; }
    const maj = (best[1] + (best[2] ? 3 : 0)) % 12; let f = maj * 7 % 12; if (f > 6) f -= 12; return { f, m: best[2] };
  }
  /* 박자 소리와 다른 빠르기로 불렀으면 부른 빠르기를 따른다 */
  const odd = N => N.filter(n => n.s % 2).length / (N.length || 1);
  function own(raw, o, g) {
    const io = raw.map((n, i) => i ? n.t - raw[i - 1].t : 9), mn = Math.min(...io), go = (bpm, grid) => ({ bpm, grid, notes: quantize(raw, { bar: o.bar, bpm, free: 1, grid }).notes }), mid = o.bpm || 92;
    /* 가장 짧은 간격이 거의 한 박이면 한 박 단위 노래로 본다 */
    let best = null; if (raw.length > 5) for (let b = Math.round(mid * .7); b <= mid * 1.5; b++) { if (mn < 41 / b) continue; const l = Math.log2(b / mid), v = quantize(raw, { bpm: b, free: 1, grid: 4, sg: .1 }).cost / raw.length + OW * l * l; if (!best || v < best[0]) best = [v, b]; }
    if (g === 4) return go(best ? best[1] : tempo(raw, o.bpm), 4); const bpm = tempo(raw, o.bpm); if (!g && best && best[0] < OC) return go(best[1], 4);
    return go(bpm, g || (io.filter(x => x < 21 / bpm).length <= raw.length * .1 ? 2 : 1));
  }
  let OW = 4, OC = 2;
  function strayed(raw, o, Q) { if (raw.length < 8 || (odd(Q.notes) < .3 && Q.notes.filter(n => n.s % 4).length < Q.notes.length * .6)) return null; const w = own(raw, o); if (w.grid === 4 && Q.notes.filter(n => n.s % 4).length >= Q.notes.length * .6) return w; return Math.abs(w.bpm / o.bpm - 1) >= .06 && (w.grid > 1 || odd(w.notes) < odd(Q.notes) * .4) ? w : null; }
  function analyze(x, sr, o = {}, onp) { const y = resample(x, sr), T = track(y, onp), S = segment(T, o), tp = o.taps && o.taps.length > 3 ? tapped(T, o.taps, S) : null, tap = tp && tp.length > 3 && tp.length >= S.notes.length * .55 && tp.length <= S.notes.length * 1.8 ? 1 : 0; const pu = o.taps ? pulse(o.taps, S.notes, o) : null; const io = o.taps ? o.taps.slice(1).map((t, i) => t - o.taps[i]) : [], mi = med(io), hold = pu ? pu.hold : io.length > 5 && io.every(v => v > mi * .45 && v < mi * 1.6); if (tap && !hold) S.notes = tp; else if (hold) S.notes = rejoin(T, S.notes, o.taps); if (pu) { const W = S.notes.map(n => { const a = pu.warp(n.t); return { ...n, t: a, e: Math.max(a + .06, pu.warp(n.e)) }; }), Q = quantize(W, { bpm: pu.bpm, t0: -.06, bar: o.bar }), bad = A => A.reduce((v, n) => v + (n.s % 4 === 0 ? 0 : n.s % 2 ? 1 : .35), 0) / A.length, K = o.bpm ? quantize(S.notes, o) : null, w4 = S.notes.length > 7 ? own(S.notes, { bpm: pu.bpm, bar: o.bar }) : null; if (w4 && w4.grid === 4 && Math.abs(w4.bpm / pu.bpm - 1) < .1 && Q.notes.filter(n => n.s % 4 === 0).length >= Q.notes.length * .5) { const sh = Math.round(Q.notes[0].s / 4) * 4 - w4.notes[0].s; Q.notes = w4.notes.map(n => ({ ...n, s: n.s + sh })); } if (!K || bad(Q.notes) < bad(K.notes) - .1) return { raw: W, tune: S.tune, bpm: pu.bpm, own: 0, tap: 1, t0: -.06, notes: Q.notes, off: 0, key: findKey(Q.notes), y, level: T.top }; } const bpm = o.bpm || tempo(S.notes), free = !o.bpm, fast = S.notes.filter((n, i, L) => i && n.t - L[i - 1].t < 21 / bpm).length, Q = quantize(S.notes, { ...o, bpm, free, grid: free && fast <= S.notes.length * .1 ? 2 : 1 }); const w = free ? null : strayed(S.notes, { bpm, bar: o.bar }, Q), R = w ? w.notes : Q.notes; return { raw: S.notes, tune: S.tune, bpm: w ? w.bpm : bpm, own: w ? 1 : 0, tap, notes: R, off: Q.off, key: findKey(R), y, level: T.top }; }
  const api = { set rj(v) { RJ = v; }, rejoin, tapped, pulse, beat, set ow(v) { OW = v; }, set oc(v) { OC = v; }, own, strayed, odd, TP, SR, resample, track, segment, tempo, quantize, findKey, analyze, f2m };
  if (typeof module !== 'undefined') module.exports = api;
  else { G.HUM = api; if (typeof WorkerGlobalScope !== 'undefined' && G instanceof WorkerGlobalScope) G.onmessage = e => { const { id, x, sr, o } = e.data; try { const r = analyze(x, sr, o, p => G.postMessage({ id, p })); G.postMessage({ id, r }, [r.y.buffer]); } catch (er) { G.postMessage({ id, err: String(er) }); } }; }
})(typeof self !== 'undefined' ? self : globalThis);
