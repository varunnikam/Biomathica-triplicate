// Copyright 2026 Biomathica. Licensed under the Apache License, Version 2.0.
// The planning rules: which controls, how many samples, which test, what to fix, and where each well goes.
(function (root, factory) {
  const api = factory(typeof module === 'object' && module.exports ? require('./power.js') : root.Power);
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Plan = api;
})(typeof self !== 'undefined' ? self : this, function (Power) {
  'use strict';

  const SOURCES = {
    n: { text: 'Lazic et al. 2018, PLoS Biology', url: 'https://doi.org/10.1371/journal.pbio.2005282' },
    miqe: { text: 'MIQE guidelines, Bustin et al. 2009', url: 'https://doi.org/10.1373/clinchem.2008.112797' },
    miqe2: { text: 'MIQE précis, Bustin et al. 2010', url: 'https://doi.org/10.1186/1471-2199-11-74' },
    edge: { text: 'Assay Guidance Manual, NCBI', url: 'https://www.ncbi.nlm.nih.gov/books/NBK558077/' }
  };

  const CONTACT = { email: 'contact@biomathica.com', url: 'mailto:contact@biomathica.com?subject=Triplicate' };

  const VESSELS = {
    p6: { name: '6-well plate', rows: 2, cols: 3 }, p12: { name: '12-well plate', rows: 3, cols: 4 },
    p24: { name: '24-well plate', rows: 4, cols: 6 }, p48: { name: '48-well plate', rows: 6, cols: 8 },
    p96: { name: '96-well plate', rows: 8, cols: 12 }, p384: { name: '384-well plate', rows: 16, cols: 24 },
    g10: { name: '10-lane gel', rows: 1, cols: 10, gel: true }, g12: { name: '12-lane gel', rows: 1, cols: 12, gel: true },
    g15: { name: '15-lane gel', rows: 1, cols: 15, gel: true }
  };

  const UNITS = {
    separate: 'Different animals, donors or plants, one condition each',
    same: 'The same animals or donors get every condition',
    days: 'Cell culture repeated on different days, every condition each day',
    ownday: 'Cell culture, each condition on its own day',
    oneculture: 'Several wells or dishes from one culture on one day'
  };

  // wells: default wells on each plate (0 = needs no well here). need: leaving it out gets a warning.
  const KINDS = {
    viability: { name: 'Cell viability or drug treatment', vessel: 'p96', controls: [
      { id: 'blank', name: 'Medium and dye, no cells', wells: 3, need: true, why: 'Shows the background signal, which you subtract from every well.' },
      { id: 'vehicle', name: 'Cells with solvent only', wells: 6, need: true, why: 'Same solvent, same final amount as the treated wells. Otherwise you cannot tell the drug from the DMSO.' },
      { id: 'kill', name: 'Cells with a compound known to kill them', wells: 3, need: true, why: 'Proves the assay can detect dead cells. Without it, "no effect" means nothing.' },
      { id: 'interfere', name: 'Compound and dye, no cells', wells: 3, why: 'Some compounds change colour or react with the dye themselves.' }] },
    elisa: { name: 'ELISA or protein assay', vessel: 'p96', standards: true, controls: [
      { id: 'blank', name: 'Buffer instead of sample', wells: 3, need: true, why: 'Shows the background signal of the plate and reagents.' },
      { id: 'known', name: 'The same known sample on every plate', wells: 2, need: true, why: 'Shows whether plates and days agree with each other.' },
      { id: 'negative', name: 'Sample known to lack the target', wells: 2, why: 'Shows how much signal comes from things that are not your target.' },
      { id: 'spike', name: 'Sample with a known amount added', wells: 2, why: 'Shows whether something in the sample hides or boosts the signal.' }] },
    qpcr: { name: 'qPCR', vessel: 'p96', genes: true, controls: [
      { id: 'ntc', name: 'Water instead of template, for each gene', wells: 2, perGene: true, need: true, why: 'Catches contamination and primer dimers.', source: 'miqe2' },
      { id: 'nort', name: 'No reverse transcriptase, for each gene', wells: 1, perGene: true, need: true, why: 'Catches genomic DNA left in the RNA. Ideally check every RNA sample once.', source: 'miqe2' },
      { id: 'calibrator', name: 'The same cDNA on every plate, for each gene', wells: 2, perGene: true, why: 'Lets you compare Cq values between plates.' }] },
    enzyme: { name: 'Enzyme assay', vessel: 'p96', controls: [
      { id: 'noenzyme', name: 'Everything except the enzyme', wells: 3, need: true, why: 'Shows how fast the substrate changes on its own.' },
      { id: 'nosubstrate', name: 'Everything except the substrate', wells: 3, need: true, why: 'Shows the signal of the enzyme mix itself.' },
      { id: 'inhibited', name: 'Enzyme with a known inhibitor', wells: 3, why: 'Shows the lowest rate the assay can measure.' },
      { id: 'solvent', name: 'Enzyme with solvent only', wells: 3, why: 'Needed when anything you add is dissolved in DMSO or ethanol.' }] },
    western: { name: 'Western blot', vessel: 'g15', gel: true, controls: [
      { id: 'positive', name: 'Lysate known to contain the target', wells: 1, need: true, why: 'Proves the antibody and the transfer worked.' },
      { id: 'negative', name: 'Lysate without the target, best a knockout', wells: 1, need: true, why: 'Shows whether the band is really your protein.' },
      { id: 'loading', name: 'Loading control or total protein stain', wells: 0, need: true, why: 'Shows that lanes got equal protein. Check that your treatment does not change it.' },
      { id: 'noprimary', name: 'Strip without primary antibody', wells: 0, why: 'Shows bands that come from the secondary antibody alone.' }] },
    other: { name: 'Something else', vessel: 'p96', controls: [
      { id: 'blank', name: 'Everything except the sample', wells: 3, need: true, why: 'Shows the background signal.' },
      { id: 'negative', name: 'Sample where you expect no effect', wells: 3, need: true, why: 'Shows what "nothing happened" looks like.' },
      { id: 'positive', name: 'Sample where you know there is an effect', wells: 3, need: true, why: 'Proves the assay can show an effect at all.' }] }
  };

  function defaults(kind = 'viability') {
    const K = KINDS[kind];
    return { version: 1, title: '', kind, ask: 'groups', groups: ['Control', 'Treated'], unit: kind === 'viability' ? 'days' : 'separate',
      outcome: 'number', diff: '', sd: '', p1: '', p2: '', fold: '2', logsd: '', power: 80, n: 3, wells: K.gel ? 1 : 3,
      top: '100', step: '3', count: 8, unitName: 'µM', genes: ['Gene 1'], refs: ['Ref 1', 'Ref 2', 'Ref 3'],
      vessel: K.vessel, edge: kind === 'viability', order: 'random', seed: 1, levels: 8, levelWells: 2,
      controls: Object.fromEntries(K.controls.map(c => [c.id, !!c.need])), random: false, blind: false };
  }
  // Rebuilds a plan from a saved file, keeping only what is recognised.
  function restore(raw) {
    if (!raw || typeof raw !== 'object' || !Object.hasOwn(KINDS, raw.kind)) throw new Error('This file is not a Triplicate plan.');
    const base = defaults(raw.kind), out = { ...base };
    const words = (a, max) => a.filter(v => typeof v === 'string').slice(0, max).map(v => v.slice(0, 60));
    for (const k of ['title', 'diff', 'sd', 'p1', 'p2', 'fold', 'logsd', 'top', 'step', 'unitName']) if (typeof raw[k] === 'string') out[k] = raw[k].slice(0, 120);
    for (const [k, lo, hi] of [['power', 50, 99], ['n', 1, 200], ['wells', 1, 12], ['count', 3, 24], ['seed', 1, 999999], ['levels', 0, 16], ['levelWells', 1, 4]])
      if (Number.isInteger(raw[k])) out[k] = Math.min(hi, Math.max(lo, raw[k]));
    for (const k of ['edge', 'random', 'blind']) if (typeof raw[k] === 'boolean') out[k] = raw[k];
    if (['groups', 'dose'].includes(raw.ask)) out.ask = raw.ask;
    if (Object.hasOwn(UNITS, raw.unit)) out.unit = raw.unit;
    if (['number', 'yesno'].includes(raw.outcome)) out.outcome = raw.outcome;
    if (['random', 'together', 'ordered'].includes(raw.order)) out.order = raw.order;
    if (Object.hasOwn(VESSELS, raw.vessel) && !!VESSELS[raw.vessel].gel === !!KINDS[raw.kind].gel) out.vessel = raw.vessel;
    if (Array.isArray(raw.groups) && raw.groups.length) out.groups = words(raw.groups, 6);
    if (Array.isArray(raw.genes) && raw.genes.length) out.genes = words(raw.genes, 12);
    if (Array.isArray(raw.refs)) out.refs = words(raw.refs, 6);
    if (!out.groups.length) out.groups = base.groups;
    if (raw.controls && typeof raw.controls === 'object') for (const c of KINDS[raw.kind].controls) out.controls[c.id] = !!raw.controls[c.id];
    return out;
  }

  function num(v) {
    const s = String(v ?? '').trim().replace(',', '.');
    return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s) ? Number(s) : null;
  }
  const plural = (n, w, many = w + 's') => `${n} ${n === 1 ? w : many}`;
  const list = a => a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`;
  const names = p => p.groups.map((g, i) => g.trim() || (p.ask === 'dose' ? `Compound ${i + 1}` : `Group ${i + 1}`));
  const show = v => String(+v.toPrecision(3));

  /* ---------- sample size ---------- */
  const isMatched = p => p.unit === 'same' || p.unit === 'days';
  const isBroken = p => p.unit === 'ownday' || p.unit === 'oneculture';

  function sizing(p) {
    const k = p.groups.length, target = p.power / 100, alpha = 0.05;
    if (k < 2) return { status: 'single' };
    if (isBroken(p)) return { status: 'broken' };
    let f, hold = 0, what, max = 500;
    if (p.ask === 'groups' && p.outcome === 'yesno') {
      if (isMatched(p)) return { status: 'unsupported' };
      const a = num(p.p1), b = num(p.p2);
      if (a === null || b === null) return { status: 'missing' };
      if (a < 0 || b < 0 || a > 100 || b > 100 || a === b) return { status: 'invalid', message: 'Enter two different percentages between 0 and 100.' };
      f = n => Power.fisher({ n, p1: a / 100, p2: b / 100, alpha, m: k - 1 });
      hold = 3; max = 120; what = `a change from ${show(a)}% to ${show(b)}%`;
    } else {
      let diff, sd;
      if (p.ask === 'dose') {
        const fold = num(p.fold); sd = num(p.logsd);
        if (fold === null || sd === null) return { status: 'missing' };
        if (fold <= 0 || fold === 1 || sd <= 0) return { status: 'invalid', message: 'The fold change must be above 0 and not 1, and the SD must be above 0.' };
        diff = Math.abs(Math.log10(fold)); what = `a ${show(fold)}-fold difference in IC50`;
      } else {
        diff = num(p.diff); sd = num(p.sd);
        if (diff === null || sd === null) return { status: 'missing' };
        diff = Math.abs(diff);
        if (!(diff > 0) || !(sd > 0)) return { status: 'invalid', message: 'The difference and the SD must both be above 0.' };
        what = `a difference of ${show(diff)}`;
      }
      f = isMatched(p) ? n => Power.matched({ n, m: k - 1, diff, sd, alpha }) : k === 2 ? n => Power.twoGroups({ n, diff, sd, alpha }) : n => Power.tukeyPair({ n, k, diff, sd, alpha });
    }
    const suggested = Power.sampleSize(f, target, { hold, max });
    const suggest = suggested === null ? null : Math.max(3, suggested);
    // n values for the chart: always include the chosen and the suggested one
    const top = Math.max(8, p.n, suggest || 0), step = Math.max(1, Math.ceil((top - 1) / 11)), ns = new Set([p.n]);
    if (suggest) ns.add(suggest);
    for (let n = 2; n <= top; n += step) ns.add(n);
    const curve = [...ns].filter(n => n >= 2).sort((a, b) => a - b).map(n => ({ n, power: f(n) }));
    return { status: 'ok', power: p.n < 2 ? 0 : f(p.n), suggest, curve, what, max };
  }

  /* ---------- test ---------- */
  function chooseTest(p) {
    const t = baseTest(p);
    if (KINDS[p.kind].genes && !isBroken(p) && p.outcome === 'number' && p.ask === 'groups' && p.groups.length > 1) t.how += ' Use the ΔCq values (target gene minus the mean of the reference genes), not fold changes, and repeat this for each target gene.';
    return t;
  }
  function baseTest(p) {
    const g = names(p), k = g.length, m = isMatched(p), by = p.unit === 'days' ? 'day' : 'animal or donor';
    if (isBroken(p)) return { name: 'No test can rescue this design', how: 'Change how the repeats are made first. Then the right test appears here.', halfmax: false };
    if (p.ask === 'dose') {
      const fit = 'Fit a four-parameter curve to each run separately to get one IC50 per run. ';
      if (k === 1) return { name: 'Dose-response curve fit', how: `${fit}Report the mean of the log10 IC50 values with its 95% confidence interval.`, halfmax: true };
      if (k === 2) return { name: `${m ? 'Paired' : 'Welch'} t test on log10 IC50`, how: `${fit}Then compare the log10 IC50 values${m ? `, paired by ${by}` : ''}.`, halfmax: true };
      return m ? { name: 'Repeated-measures ANOVA on log10 IC50', how: `${fit}Then compare the log10 IC50 values with ${by} as the matching factor, followed by paired t tests against ${g[0]} with Holm correction.`, halfmax: false }
        : { name: 'One-way ANOVA with Tukey on log10 IC50', how: `${fit}Then compare the log10 IC50 values between compounds.`, halfmax: true };
    }
    if (p.outcome === 'yesno') {
      if (m) return { name: k === 2 ? 'McNemar test' : "Cochran's Q test", how: 'Yes or no answers from matched samples need a test that respects the matching. Ask a statistician about the sample size, because Triplicate does not calculate it for this case.', halfmax: false };
      return { name: 'Fisher exact test', how: k === 2 ? `Compare the counts of yes and no in ${g[0]} and ${g[1]}.` : `Compare each group with ${g[0]}, with Holm correction for ${k - 1} comparisons.`, halfmax: false };
    }
    if (k === 1) return { name: 'No comparison yet', how: 'Add a second group, or decide which fixed value you will compare this group with.', halfmax: false };
    if (m) return k === 2 ? { name: 'Paired t test', how: `Pair ${g[0]} and ${g[1]} by ${by}.`, halfmax: true }
      : { name: 'Repeated-measures ANOVA', how: `Use ${by} as the matching factor, then compare each condition with ${g[0]} using paired t tests with Holm correction.`, halfmax: false };
    return k === 2 ? { name: 'Welch t test', how: `Compare ${g[0]} with ${g[1]}. It does not assume that both groups vary equally.`, halfmax: true }
      : { name: 'One-way ANOVA, then Tukey', how: 'ANOVA asks whether any group differs. Tukey then compares every pair and corrects for doing so many comparisons.', halfmax: true };
  }

  /* ---------- plate ---------- */
  function rng(seed) { // mulberry32
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function shuffle(a, r) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  const rowName = r => String.fromCharCode(65 + r);

  function doses(p) {
    const top = num(p.top), step = num(p.step);
    if (!(top > 0) || !(step > 1)) return null;
    return Array.from({ length: p.count }, (_, i) => top / step ** i);
  }

  function layout(p) {
    const V = VESSELS[p.vessel], K = KINDS[p.kind], g = names(p), t = V.gel ? 1 : p.wells;
    const genes = K.genes ? [...p.genes, ...p.refs].map(s => s.trim()).filter(Boolean) : [null];
    if (!genes.length) return { error: 'Name at least one gene.' };
    const ds = p.ask === 'dose' ? doses(p) : [null];
    if (!ds) return { error: 'The top dose must be above 0 and the dilution step above 1.' };
    const edge = p.edge && !V.gel && V.rows > 2 && V.cols > 2;
    const usable = [];
    for (let r = 0; r < V.rows; r++) for (let c = 0; c < V.cols; c++)
      if (!edge || (r > 0 && c > 0 && r < V.rows - 1 && c < V.cols - 1)) usable.push([r, c]);

    // fixed positions: ladder, and standards in blocks of neighbouring columns
    const fixed = [];
    if (V.gel) fixed.push({ r: 0, c: 0, type: 'ladder', label: 'Size ladder' });
    if (K.standards && p.levels > 0) {
      const rows = [...new Set(usable.map(u => u[0]))], cols = [...new Set(usable.map(u => u[1]))];
      const w = p.levelWells;
      if (Math.ceil(p.levels / rows.length) * w > cols.length) return { error: 'The standard curve does not fit on this plate. Use fewer standards or a bigger plate.' };
      for (let l = 0; l < p.levels; l++) for (let j = 0; j < w; j++)
        fixed.push({ r: rows[l % rows.length], c: cols[Math.floor(l / rows.length) * w + j], type: 'standard', level: l, label: `Standard ${l + 1}`, rep: j });
    }
    const taken = new Set(fixed.map(f => `${f.r},${f.c}`)), free = usable.filter(([r, c]) => !taken.has(`${r},${c}`));

    const ctrl = [];
    for (const c of K.controls) if (p.controls[c.id] && c.wells) for (const gene of c.perGene ? genes : [null])
      ctrl.push({ type: 'control', id: c.id, label: c.name, gene, size: V.gel ? 1 : c.wells });
    const ctrlWells = ctrl.reduce((s, c) => s + c.size, 0);
    const blockWells = g.length * ds.length * genes.length * t, room = free.length - ctrlWells;
    const place = V.gel ? 'gel' : 'plate';
    const perPlate = Math.floor(room / blockWells);
    const need = `One full set needs ${blockWells} ${V.gel ? 'lanes' : 'wells'} and the controls need ${ctrlWells}, but only ${free.length} are free on this ${place}.`;
    if (perPlate < 1) return { error: `${need} Choose a bigger ${place}${V.gel ? '' : ', fewer wells per sample'} or fewer ${p.ask === 'dose' ? 'compounds or doses' : 'groups'}.${edge ? ' Using the outer wells also frees space.' : ''}`, short: true };

    const per = p.unit === 'days' ? 1 : perPlate, count = Math.ceil(p.n / per), r = rng(p.seed), plates = [];
    if (count > 60) return { error: `This plan needs ${count} ${place}s. Use a bigger ${place} or fewer samples.` };
    for (let b = 0; b < count; b++) {
      const items = ctrl.map(c => ({ ...c }));
      for (let s = b * per; s < Math.min(p.n, (b + 1) * per); s++)
        g.forEach((label, gi) => ds.forEach((dose, di) => genes.forEach((gene, ge) => items.push({ type: 'sample', group: gi, label, sample: s, dose, di, gene, ge, size: t }))));
      const cells = Array.from({ length: V.rows }, () => Array(V.cols).fill(null));
      if (edge) for (let i = 0; i < V.rows; i++) for (let j = 0; j < V.cols; j++) if (!usable.some(u => u[0] === i && u[1] === j)) cells[i][j] = { type: 'edge', label: 'Medium or buffer only' };
      for (const f of fixed) cells[f.r][f.c] = f;
      const put = ([i, j], it, rep) => { const { size, ...rest } = it; cells[i][j] = { ...rest, rep }; };
      const empty = () => free.filter(([i, j]) => !cells[i][j]);
      if (p.order === 'together' && !V.gel) {
        // keep each sample's wells side by side; place the longest runs first
        const left = [];
        for (const it of shuffle(items, r).sort((a, c) => c.size - a.size)) {
          const spots = empty(), set = new Set(spots.map(String));
          const at = spots.filter(([i, j]) => Array.from({ length: it.size }, (_, q) => set.has(`${i},${j + q}`)).every(Boolean));
          if (at.length) { const [i, j] = at[0]; for (let q = 0; q < it.size; q++) put([i, j + q], it, q); } else left.push(it);
        }
        const rest = left.flatMap(it => Array.from({ length: it.size }, (_, q) => [it, q])), spots = empty();
        rest.forEach(([it, q], i) => put(spots[i], it, q));
      } else {
        const wells = items.flatMap(it => Array.from({ length: it.size }, (_, q) => [it, q]));
        if (p.order !== 'ordered') shuffle(wells, r);
        wells.forEach(([it, q], i) => put(free[i], it, q));
      }
      plates.push(cells);
    }
    return { plates, V, perPlate: per, edge, sampleWells: blockWells * p.n, controlWells: (ctrlWells + fixed.length) * count, genes, ds, place };
  }
  const wellName = (V, r, c) => V.gel ? `Lane ${c + 1}` : rowName(r) + (c + 1);

  /* ---------- checks ---------- */
  function checks(p, size, lay) {
    const out = [], K = KINDS[p.kind], g = names(p), add = (level, title, text, source) => out.push({ level, title, text, source: SOURCES[source] });
    const V = VESSELS[p.vessel], t = V.gel ? 1 : p.wells, k = g.length;
    if (p.unit === 'oneculture') add('stop', 'Your n is 1, not ' + p.n, 'Wells or dishes from one culture on one day are repeats of the same sample. They show how steady your pipetting is, not whether the effect is real. Repeat the whole experiment on different days, or with different donors.', 'n');
    if (p.unit === 'ownday') add('stop', 'You cannot separate the condition from the day', 'If each condition has its own day, any difference could come from the day: other cells, reagents or incubator. Run every condition on every day.');
    if (lay.error) add('stop', 'The layout does not work', lay.error);
    if (!isBroken(p)) {
      if (p.n < 3 && k > 1) add('stop', 'Too few independent samples', `With n = ${p.n} you can hardly judge how much samples vary. Plan at least 3, and more if the sample size calculation asks for it.`);
      if (size.status === 'invalid') add('stop', 'Check the sample size numbers', size.message);
      if (size.status === 'ok' && size.power < p.power / 100 - 5e-4) add('warn', `You may miss a real effect`, size.suggest ? `With n = ${p.n}, your chance of catching ${size.what} is only ${Math.round(size.power * 100)}%. n = ${size.suggest} reaches your goal of ${p.power}%.` : `Even ${size.max} samples per group would not reach ${p.power}%. Reduce the variation or look for a bigger effect.`);
      if (size.status === 'missing') add('warn', 'The sample size is still a guess', 'Enter the smallest difference that would matter to you and the SD from earlier data or a pilot experiment.');
    }
    const missing = K.controls.filter(c => c.need && !p.controls[c.id]);
    if (missing.length) add('warn', missing.length === 1 ? 'A key control is missing' : `${missing.length} key controls are missing`, `${list(missing.map(c => `"${c.name}"`))}. See Controls for what ${missing.length === 1 ? 'it tells' : 'they tell'} you.`);
    if (K.standards && !p.levels) add('warn', 'There is no standard curve', 'Without standards you can only compare signals, not report concentrations.');
    if (K.genes && p.refs.filter(s => s.trim()).length < 3) add('warn', 'Few reference genes', 'The MIQE authors advise against fewer than three, unless you have shown that yours stay stable under your conditions.', 'miqe2');
    if (p.ask === 'dose') {
      if (p.count < 6) add('warn', 'Few doses', 'A four-parameter curve needs points on both flat ends and on the slope. Plan about 8 doses or more.');
      const ds = doses(p);
      if (ds && ds[0] / ds[ds.length - 1] < 100) add('warn', 'Narrow dose range', `Your doses span ${show(ds[0] / ds[ds.length - 1])}-fold. With a typical slope of 1, a curve needs 81-fold just to go from 10% to 90%. Widen the range so both flat ends are visible.`);
    }
    if (p.order === 'ordered') add('warn', 'The layout is not random', 'Groups that sit together share the same corner, edge and pipetting time. Those differences can look like a real effect.');
    if (!p.edge && !V.gel && V.rows > 2 && ['viability', 'other'].includes(p.kind)) add('tip', 'The outer wells are in use', 'They evaporate faster during long incubations. Fill them with medium or buffer if you have wells to spare.', 'edge');
    if (t === 1 && !V.gel) add('tip', 'One well per sample', 'A single bad well loses the whole sample. Two or three wells protect you from pipetting mistakes.');
    if (t > 4) add('tip', `${t} wells per sample is a lot`, 'Extra wells do not raise n. Use them for more independent samples instead.', 'n');
    if (!lay.error && lay.plates.length > 1 && p.unit !== 'days') add('tip', `The samples span ${lay.plates.length} ${lay.place}s`, `Each ${lay.place} holds the same number of samples from every group and its own controls. Compare groups within a ${lay.place} before you pool the results.`);
    if (['separate', 'same'].includes(p.unit) && !p.random) add('tip', p.unit === 'separate' ? 'Assign the groups at random' : 'Randomise the order of the conditions', p.unit === 'separate' ? 'Decide by random numbers who goes in which group, not by hand or by cage. For patients or genotypes, where you cannot assign, match age and sex instead.' : 'Otherwise the first condition always goes to a fresher sample.');
    if (!p.blind) add('tip', 'Measure without knowing the group', 'Ask a colleague to code the samples, above all if you count or score anything by eye.');
    const rank = { stop: 0, warn: 1, tip: 2 };
    return out.sort((a, b) => rank[a.level] - rank[b.level]);
  }

  function summary(p, lay) {
    const g = names(p), t = lay.V && lay.V.gel ? 1 : p.wells, bits = [];
    bits.push(plural(g.length, p.ask === 'dose' ? 'compound' : 'group'));
    if (p.ask === 'dose') bits.push(plural(p.count, 'dose'));
    bits.push(isBroken(p) ? plural(p.n, 'repeat') : `${p.n} independent ${p.unit === 'days' ? (p.n === 1 ? 'run' : 'runs') : p.n === 1 ? 'sample' : 'samples'}`);
    if (lay.genes && lay.genes[0]) bits.push(plural(lay.genes.length, 'gene'));
    if (!(lay.V && lay.V.gel)) bits.push(plural(t, 'well') + ' each');
    return bits.join(' × ');
  }

  function methods(p, size, test, lay) {
    if (isBroken(p) || lay.error) return 'Fix the problems marked in red first. The methods text appears once the design works.';
    const g = names(p), t = lay.V.gel ? 1 : p.wells, s = [];
    const unit = { separate: 'independent samples per group', same: 'animals or donors, each measured under every condition', days: 'independent experiments on different days, each including every condition' }[p.unit];
    s.push(`${p.ask === 'dose' ? `${list(g)} ${g.length === 1 ? 'was' : 'were'} tested at ${p.count} doses (top dose ${p.top.trim()} ${p.unitName.trim()}, 1:${p.step.trim()} dilutions)` : `${g.length === 1 ? g[0] + ' was measured' : `${list(g)} were compared`}`} using n = ${p.n} ${unit}.`);
    if (t > 1) s.push(`Each sample was measured in ${t} wells, which were averaged before the analysis.`);
    const c = KINDS[p.kind].controls.filter(q => p.controls[q.id]).map(q => q.name[0].toLowerCase() + q.name.slice(1));
    if (KINDS[p.kind].genes) s.push(`${list(p.genes.map(g => g.trim()).filter(Boolean)) || 'Target genes'} ${p.genes.length === 1 ? 'was' : 'were'} measured by qPCR${p.refs.some(g => g.trim()) ? ` and normalised to ${list(p.refs.map(g => g.trim()).filter(Boolean))}` : ''}.`);
    if (c.length) s.push(`Controls were: ${c.join('; ')}.`);
    if (p.order !== 'ordered') s.push(`${lay.V.gel ? 'Lane' : 'Well'} positions were randomised${p.order === 'together' ? ' with the wells of each sample kept together' : ''} (Triplicate software, seed ${p.seed}).`);
    if (size.status === 'ok') s.push(`${p.n >= 2 ? `This sample size gives ${Math.round(size.power * 100)}% power to detect ${size.what}${p.outcome === 'yesno' && p.ask === 'groups' ? '' : ` (${isMatched(p) ? 'SD of the paired differences' : 'SD'} ${p.ask === 'dose' ? `${p.logsd.trim()} on the log10 scale` : p.sd.trim()})`} at a two-sided significance level of 5%${g.length > 2 ? ', corrected for multiple comparisons' : ''}.` : ''}`);
    if (p.random && p.unit === 'separate') s.push('Samples were assigned to groups at random.');
    if (p.blind) s.push('Measurements were made without knowledge of the group.');
    s.push(`Planned analysis: ${test.name[0].toLowerCase() === test.name[0] ? test.name : /^(Welch|Fisher|McNemar|Cochran)/.test(test.name) ? test.name : test.name[0].toLowerCase() + test.name.slice(1)}.`);
    return s.join(' ');
  }

  function evaluate(p) {
    const size = sizing(p), test = chooseTest(p), lay = layout(p);
    return { size, test, layout: lay, checks: checks(p, size, lay), summary: summary(p, lay), methods: methods(p, size, test, lay) };
  }

  function csv(p, lay) {
    const q = v => { let s = String(v ?? ''); if (/^[=+@-]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const rows = [['Plate', 'Well', 'Type', 'Content', 'Independent sample', 'Repeat', 'Dose', 'Gene']];
    lay.plates.forEach((pl, b) => pl.forEach((row, r) => row.forEach((w, c) => {
      const type = w ? { sample: 'Sample', control: 'Control', standard: 'Standard', ladder: 'Ladder', edge: 'Filler' }[w.type] : 'Empty';
      rows.push([b + 1, wellName(lay.V, r, c), type, w ? w.label : '', w && w.type === 'sample' ? w.sample + 1 : '', w && w.rep !== undefined ? w.rep + 1 : '', w && w.dose ? +w.dose.toPrecision(4) : '', w && w.gene ? w.gene : '']);
    })));
    return '\ufeff' + rows.map(r => r.map(q).join(',')).join('\r\n');
  }

  return { KINDS, VESSELS, UNITS, SOURCES, CONTACT, defaults, restore, evaluate, names, csv, wellName, rowName, isMatched, isBroken, num, show, plural };
});
