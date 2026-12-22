// Copyright 2026 Biomathica. Licensed under the Apache License, Version 2.0.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../app/js/plan.js');
const wells = l => l.plates.flatMap((p, b) => p.flatMap(r => r.filter(Boolean).map(w => ({ ...w, b }))));
const titles = r => r.checks.map(c => c.title).join('|');

test('every layout holds each planned well exactly once', () => {
  let ok = 0;
  for (const kind of Object.keys(P.KINDS)) for (const vessel of Object.keys(P.VESSELS)) for (const unit of Object.keys(P.UNITS))
    for (const order of ['random', 'together', 'ordered']) for (const edge of [true, false]) for (const n of [1, 4, 9]) for (const ask of ['groups', 'dose']) {
      if (!!P.VESSELS[vessel].gel !== !!P.KINDS[kind].gel) continue;
      const p = { ...P.defaults(kind), vessel, unit, order, edge, n, ask, groups: ['A', 'B', 'C'], count: 6, seed: n * 7 + 1 };
      const l = P.evaluate(p).layout;
      if (l.error) continue;
      ok++;
      const all = wells(l), t = l.V.gel ? 1 : p.wells, s = all.filter(w => w.type === 'sample');
      const keys = new Set(s.map(w => [w.group, w.sample, w.di, w.gene, w.rep].join()));
      assert.equal(s.length, 3 * n * (ask === 'dose' ? 6 : 1) * l.genes.length * t); assert.equal(keys.size, s.length);
      assert.equal(s.length, l.sampleWells); assert.equal(all.filter(w => ['control', 'standard', 'ladder'].includes(w.type)).length, l.controlWells);
      // each plate holds complete sets, so every group is on every plate equally often
      l.plates.forEach((_, b) => { const c = [0, 1, 2].map(g => s.filter(w => w.b === b && w.group === g).length); assert.ok(c[0] > 0 && c[0] === c[1] && c[1] === c[2]); });
      if (unit === 'days') assert.equal(l.plates.length, n);
    }
  assert.ok(ok > 500, `only ${ok} layouts were possible`);
});
test('repeats stay side by side when asked', () => {
  const p = { ...P.defaults('elisa'), order: 'together', n: 6 }, l = P.evaluate(p).layout;
  for (const pl of l.plates) pl.forEach(r => r.forEach((w, c) => { if (w && w.type === 'sample' && w.rep > 0) assert.deepEqual([r[c - 1].group, r[c - 1].sample, r[c - 1].rep], [w.group, w.sample, w.rep - 1]); }));
});
test('the same seed gives the same plate, another seed a different one', () => {
  const p = P.defaults(), a = JSON.stringify(P.evaluate(p).layout.plates);
  assert.equal(JSON.stringify(P.evaluate(p).layout.plates), a); assert.notEqual(JSON.stringify(P.evaluate({ ...p, seed: 2 }).layout.plates), a);
});
test('designs that cannot answer the question are stopped', () => {
  const p = { ...P.defaults(), diff: '20', sd: '10', n: 6 };
  for (const unit of ['oneculture', 'ownday']) {
    const r = P.evaluate({ ...p, unit });
    assert.equal(r.checks[0].level, 'stop'); assert.equal(r.size.status, 'broken'); assert.match(r.test.name, /No test/); assert.match(r.methods, /Fix the problems/);
  }
  assert.ok(!P.evaluate({ ...p, unit: 'days' }).checks.some(c => c.level === 'stop'));
});
test('the test fits the design', () => {
  const t = o => P.evaluate({ ...P.defaults(), ...o }).test.name, G = ['A', 'B', 'C'];
  assert.equal(t({ unit: 'separate' }), 'Welch t test'); assert.equal(t({ unit: 'days' }), 'Paired t test');
  assert.equal(t({ unit: 'separate', groups: G }), 'One-way ANOVA, then Tukey'); assert.equal(t({ unit: 'same', groups: G }), 'Repeated-measures ANOVA');
  assert.equal(t({ unit: 'separate', outcome: 'yesno' }), 'Fisher exact test'); assert.equal(t({ unit: 'same', outcome: 'yesno' }), 'McNemar test');
  assert.equal(t({ ask: 'dose', groups: ['A'] }), 'Dose-response curve fit'); assert.equal(t({ ask: 'dose', unit: 'days' }), 'Paired t test on log10 IC50');
});
test('suggested n reaches the goal and one fewer does not', () => {
  const p = { ...P.defaults(), unit: 'separate', diff: '12', sd: '10', n: 5 }, s = P.evaluate(p).size;
  assert.ok(s.suggest > 3 && s.power < 0.8);
  assert.ok(P.evaluate({ ...p, n: s.suggest }).size.power >= 0.8); assert.ok(P.evaluate({ ...p, n: s.suggest - 1 }).size.power < 0.8);
});
test('missing key controls and few reference genes are reported', () => {
  const p = P.defaults('qpcr'); p.controls.ntc = false; p.refs = ['GAPDH'];
  assert.match(titles(P.evaluate(p)), /key control is missing.*Few reference genes/);
});
test('opening a plan keeps good values and rejects bad ones', () => {
  const p = { ...P.defaults('elisa'), title: 'x', n: 7, groups: ['a', 'b'] };
  assert.deepEqual(P.restore(JSON.parse(JSON.stringify(p))), p);
  const bad = P.restore({ kind: 'elisa', n: 1e9, groups: [1, {}], vessel: 'g15', unit: 'toString', controls: 5 });
  assert.equal(bad.n, 200); assert.deepEqual(bad.groups, ['Control', 'Treated']); assert.equal(bad.vessel, 'p96'); assert.equal(bad.unit, 'separate');
  for (const v of [null, 3, {}, { kind: 'constructor' }]) assert.throws(() => P.restore(v), /not a Triplicate plan/);
});
test('CSV lists every well once', () => {
  const p = P.defaults(), l = P.evaluate(p).layout, rows = P.csv(p, l).split('\r\n');
  assert.equal(rows.length, 1 + 96 * l.plates.length); assert.ok(rows[1].startsWith('1,A1,'));
});
