// Copyright 2026 Biomathica. Licensed under the Apache License, Version 2.0.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../app/js/power.js');
const R = require('./reference.json');
const close = (got, want, tol, what) => assert.ok(Math.abs(got - want) <= tol, `${what}: got ${got}, expected ${want}`);

test('two-group and matched power match statsmodels', () => {
  for (const [n, diff, alpha, want] of R.two) close(P.twoGroups({ n, diff, sd: 1, alpha }), want, 1e-6, `two ${n} ${diff} ${alpha}`);
  for (const [n, diff, alpha, want] of R.matched) close(P.matched({ n, diff, sd: 1, alpha }), want, 1e-6, `matched ${n} ${diff} ${alpha}`);
});
test('Tukey pair power matches SciPy', () => {
  for (const [n, k, diff, want] of R.tukey) close(P.tukeyPair({ n, k, diff, sd: 1, alpha: .05 }), want, 1e-5, `tukey ${n} ${k} ${diff}`);
});
test('Fisher exact power matches a full enumeration with SciPy', () => {
  for (const [n, p1, p2, want] of R.fisher) close(P.fisher({ n, p1, p2, alpha: .05 }), want, 1e-9, `fisher ${n}`);
});
test('sample sizes match statsmodels', () => {
  for (const [diff, power, two, pair] of R.size) {
    assert.equal(P.sampleSize(n => P.twoGroups({ n, diff, sd: 1, alpha: .05 }), power), two);
    assert.equal(P.sampleSize(n => P.matched({ n, diff, sd: 1, alpha: .05 }), power), pair);
  }
  assert.equal(P.sampleSize(n => P.twoGroups({ n, diff: .01, sd: 1, alpha: .05 }), .8), null);
});
test('with two groups Tukey is the same as the t test', () => {
  close(P.tukeyPair({ n: 6, k: 2, diff: 1.4, sd: 1, alpha: .05 }), P.twoGroups({ n: 6, diff: 1.4, sd: 1, alpha: .05 }), 1e-7, 'power');
});
