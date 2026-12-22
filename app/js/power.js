// Copyright 2026 Biomathica. Licensed under the Apache License, Version 2.0.
// Statistical power and sample size. No dependencies; runs in the browser and in Node.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Power = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const LANCZOS = [0.99999999999980993, 676.5203681218851, -1259.1392167224028,
    771.32342877765313, -176.61502916214059, 12.507343278686905,
    -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  function lgamma(x) {
    if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
    x -= 1;
    let a = LANCZOS[0];
    const t = x + 7.5;
    for (let i = 1; i < 9; i++) a += LANCZOS[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  }

  // Normal distribution function (series near 0, continued fraction in the tails)
  function normCdf(z) {
    if (z > 0) return 1 - normCdf(-z);
    const a = -z, pdf = Math.exp(-a * a / 2) / Math.sqrt(2 * Math.PI);
    if (a > 38) return 0;
    if (a < 3) {
      let term = a, s = a;
      for (let k = 1; k < 200; k++) { term *= a * a / (2 * k + 1); s += term; if (term < 1e-17 * s) break; }
      return 0.5 - pdf * s;
    }
    let f = 0;
    for (let k = 80; k > 0; k--) f = k / (a + f);
    return pdf / (a + f);
  }

  const GL = (() => { // 16-point Gauss-Legendre rule
    const n = 16, xs = [], ws = [];
    for (let i = 0; i < n; i++) {
      let x = Math.cos(Math.PI * (i + 0.75) / (n + 0.5)), dp = 0;
      for (let it = 0; it < 100; it++) {
        let p0 = 1, p1 = x;
        for (let k = 2; k <= n; k++) [p0, p1] = [p1, ((2 * k - 1) * x * p1 - (k - 1) * p0) / k];
        dp = n * (x * p1 - p0) / (x * x - 1);
        const dx = p1 / dp; x -= dx;
        if (Math.abs(dx) < 1e-16) break;
      }
      xs.push(x); ws.push(2 / ((1 - x * x) * dp * dp));
    }
    return { xs, ws };
  })();
  function integrate(f, a, b, panels) {
    const h = (b - a) / panels;
    let s = 0;
    for (let p = 0; p < panels; p++) for (let i = 0; i < 16; i++) s += GL.ws[i] * f(a + (p + 0.5) * h + GL.xs[i] * h / 2);
    return s * h / 2;
  }

  // Average g(s) over s = sample SD / true SD with df degrees of freedom.
  function overSd(df, g) {
    const c = Math.log(2) + (df / 2) * Math.log(df / 2) - lgamma(df / 2);
    const lo = Math.max(0, 1 - 9 / Math.sqrt(2 * df)), hi = 1 + 9 / Math.sqrt(2 * df);
    const h = s => Math.exp(c + (df - 1) * Math.log(s) - df * s * s / 2) * g(s);
    // With few degrees of freedom everything happens near 0, so put more points there (s = u^3).
    return lo > 0 ? integrate(h, lo, hi, 12) : integrate(u => 3 * u * u * h(u ** 3), 0, Math.cbrt(hi), 16);
  }

  // Chance that |T| exceeds crit when T is noncentral t (ncp = 0 gives the ordinary two-sided p value).
  const tBeyond = (crit, df, ncp = 0) => Math.min(1, overSd(df, s => normCdf(ncp - crit * s) + normCdf(-ncp - crit * s)));

  function solve(tail, alpha) { // the point where a falling tail function equals alpha
    let lo = 0, hi = 4;
    while (tail(hi) > alpha && hi < 1e7) hi *= 2;
    for (let i = 0; i < 80 && hi - lo > 1e-11 * hi; i++) { const m = (lo + hi) / 2; if (tail(m) > alpha) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }
  const memo = new Map();
  const cached = (key, f) => { if (!memo.has(key)) memo.set(key, f()); return memo.get(key); };
  const tCritical = (alpha, df) => cached(`t${alpha},${df}`, () => solve(q => tBeyond(q, df), alpha));

  const Z = (() => { // fixed grid for the range of k normal values
    const out = [];
    for (let p = 0; p < 8; p++) for (let i = 0; i < 16; i++) {
      const z = -8 + (p + 0.5) * 2 + GL.xs[i];
      out.push({ z, w: GL.ws[i] * Math.exp(-z * z / 2) / Math.sqrt(2 * Math.PI), cdf: normCdf(z) });
    }
    return out;
  })();
  // Chance that the range of k normal values exceeds w. Tabulated once per k, then read off by
  // six-point interpolation, because the critical value needs it thousands of times.
  const STEP = 0.02, POINTS = 900;
  const rangeTable = k => cached(`r${k}`, () => Array.from({ length: POINTS }, (_, i) => {
    let t = 0;
    for (const n of Z) t += n.w * (n.cdf - normCdf(n.z - i * STEP)) ** (k - 1);
    return 1 - k * t;
  }));
  function rangeBeyond(w, table) {
    const x = w / STEP;
    if (x >= POINTS - 1) return 0;
    const i0 = Math.min(POINTS - 6, Math.max(0, Math.floor(x) - 2));
    let s = 0;
    for (let i = 0; i < 6; i++) {
      let l = table[i0 + i];
      for (let j = 0; j < 6; j++) if (j !== i) l *= (x - i0 - j) / (i - j);
      s += l;
    }
    return Math.max(0, s);
  }
  const tukeyUpper = (q, k, df) => { const table = rangeTable(k); return overSd(df, s => rangeBeyond(q * s, table)); };
  const tukeyCritical = (alpha, k, df) => cached(`q${alpha},${k},${df}`, () => solve(q => tukeyUpper(q, k, df), alpha));

  /* Power of each design. diff = smallest difference that matters, sd as described. */

  // Two separate groups, two-sided t test, n per group. sd = spread between samples within a group.
  const twoGroups = ({ n, diff, sd, alpha }) => n < 2 ? 0 : tBeyond(tCritical(alpha, 2 * n - 2), 2 * n - 2, diff / sd * Math.sqrt(n / 2));

  // k separate groups: chance that Tukey's test after ANOVA picks up one given pair that differs by diff.
  const tukeyPair = ({ n, k, diff, sd, alpha }) => {
    if (n < 2) return 0;
    const df = k * (n - 1);
    return tBeyond(tukeyCritical(alpha, k, df) / Math.SQRT2, df, diff / sd * Math.sqrt(n / 2));
  };

  // Matched conditions, paired t test, n pairs. sd = spread of the paired differences.
  // m = number of comparisons made; alpha is shared equally between them (Bonferroni).
  const matched = ({ n, m = 1, diff, sd, alpha }) => n < 2 ? 0 : tBeyond(tCritical(alpha / m, n - 1), n - 1, diff / sd * Math.sqrt(n));

  // Two proportions, two-sided Fisher exact test, n per group. Exact, by listing every outcome.
  function fisher({ n, p1, p2, alpha, m = 1 }) {
    const lf = [0];
    for (let i = 1; i <= 2 * n; i++) lf[i] = lf[i - 1] + Math.log(i);
    const choose = (a, b) => lf[a] - lf[b] - lf[a - b];
    const binom = p => Array.from({ length: n + 1 }, (_, x) => p <= 0 ? +(x === 0) : p >= 1 ? +(x === n) : Math.exp(choose(n, x) + x * Math.log(p) + (n - x) * Math.log(1 - p)));
    const A = binom(p1), B = binom(p2);
    let power = 0;
    for (let t = 0; t <= 2 * n; t++) { // t = total "yes" in both groups
      const lo = Math.max(0, t - n), hi = Math.min(n, t), pr = [];
      for (let x = lo; x <= hi; x++) pr.push(Math.exp(choose(n, x) + choose(n, t - x) - choose(2 * n, t)));
      for (let x = lo; x <= hi; x++) {
        const w = A[x] * B[t - x];
        if (w < 1e-15) continue;
        const here = pr[x - lo] * (1 + 1e-7);
        let p = 0;
        for (const v of pr) if (v <= here) p += v;
        if (p <= alpha / m) power += w;
      }
    }
    return Math.min(1, power);
  }

  // Smallest n (at least 2) whose power reaches the target, or null above max.
  // Fisher power zigzags with n, so require the target to hold for the next few n as well.
  function sampleSize(power, target, { max = 1000, hold = 0 } = {}) {
    if (hold) {
      let run = 0;
      for (let n = 2; n <= max; n++) { run = power(n) >= target ? run + 1 : 0; if (run > hold) return n - hold; }
      return null;
    }
    if (power(max) < target) return null;
    let lo = 1, hi = max;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (power(mid) >= target) hi = mid; else lo = mid; }
    return hi;
  }

  return { normCdf, tBeyond, tCritical, tukeyUpper, tukeyCritical, twoGroups, tukeyPair, matched, fisher, sampleSize };
});
