// Copyright 2026 Biomathica. Licensed under the Apache License, Version 2.0.
(function () {
  'use strict';
  const P = window.Plan, D = window.Draw, esc = D.esc, $ = id => document.getElementById(id);
  const desktop = window.triplicate || null; // present only in the desktop app

  const EXAMPLE = { ...P.defaults('viability'), title: 'Example: does the new compound slow cell growth?', groups: ['Solvent only', 'Low dose', 'High dose'],
    diff: '20', sd: '9', n: 3, wells: 6, unitName: 'µM', controls: { blank: true, vehicle: false, kill: true, interfere: false } };
  let plan = structuredClone(EXAMPLE), result = null, plate = 0, saved = JSON.stringify(plan);

  /* ---------- form ---------- */
  const field = (k, label, extra = '') => `<label><span>${label}</span><input data-k="${k}" value="${esc(plan[k])}" ${extra}></label>`;
  const count = (k, label, min, max) => `<label><span>${label}</span><input type="number" data-n="${k}" min="${min}" max="${max}" value="${plan[k]}"></label>`;
  const select = (k, label, items) => `<label><span>${label}</span><select data-k="${k}">${items.map(([v, t]) => `<option value="${v}"${plan[k] === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
  const tick = (k, text) => `<label class="tick"><input type="checkbox" data-b="${k}"${plan[k] ? ' checked' : ''}><span>${text}</span></label>`;
  const nameList = (k, label, min, max, color) => `<div class="names${color ? '' : ' plain'}">${plan[k].map((g, i) => `<div>${color ? D.dot(D.COLORS[i]) : ''}<input data-l="${k}" data-i="${i}" value="${esc(g)}" aria-label="${label} ${i + 1}" maxlength="60">${plan[k].length > min ? `<button type="button" data-remove="${k}" data-i="${i}" aria-label="Remove ${esc(g || label)}">×</button>` : ''}</div>`).join('')}</div>${plan[k].length < max ? `<button type="button" class="add" data-add="${k}">Add ${label.toLowerCase()}</button>` : ''}`;

  function drawForm() {
    const K = P.KINDS[plan.kind], dose = plan.ask === 'dose', gel = !!K.gel, m = P.isMatched(plan), yes = plan.outcome === 'yesno' && !dose, V = P.VESSELS[plan.vessel];
    let size = '';
    if (plan.groups.length > 1) {
      if (dose) size = `<div class="two">${field('fold', 'Fold change in IC50 that matters', 'inputmode="decimal"')}${field('logsd', m ? 'SD of the log10 IC50 differences' : 'SD of log10 IC50', 'inputmode="decimal"')}</div>`;
      else if (yes) size = `<div class="two">${field('p1', 'Yes in the first group (%)', 'inputmode="decimal"')}${field('p2', 'Yes in the other group (%)', 'inputmode="decimal"')}</div>`;
      else size = `<div class="two">${field('diff', 'Smallest difference that matters', 'inputmode="decimal"')}${field('sd', m ? 'SD of the matched differences' : 'SD between samples', 'inputmode="decimal"')}</div>`;
      if (!yes) size += `<p class="help">${m ? `Take the difference between two conditions within each ${plan.unit === 'days' ? 'run' : 'animal or donor'}. The SD is how much that difference varies.` : plan.kind === 'qpcr' ? 'Enter both in Cq cycles: a 2-fold change is a ΔCq difference of 1. Take the SD of ΔCq between independent samples.' : 'Take the SD from earlier data, a pilot or a similar paper. Use independent samples, not repeat wells.'}</p>`;
    }
    $('form').innerHTML = `
      <fieldset><legend>What are you measuring?</legend>
        ${select('kind', 'Method', Object.entries(P.KINDS).map(([k, v]) => [k, v.name]))}
        ${gel ? '' : select('ask', 'Question', [['groups', 'Do these groups differ?'], ['dose', 'Which dose works (IC50, EC50)?']])}
        ${dose ? '' : select('outcome', 'Each sample gives you', [['number', 'A number (signal, amount)'], ['yesno', 'Yes or no (alive, dead)']])}
      </fieldset>
      <fieldset><legend>${dose ? 'Which compounds?' : 'Which groups?'}</legend>
        ${dose ? '' : '<p class="help">Put the group you compare against first.</p>'}
        ${nameList('groups', dose ? 'Compound' : 'Group', 1, 6, true)}
        ${dose ? `<div class="two">${field('top', 'Highest dose', 'inputmode="decimal"')}${field('unitName', 'Unit', 'maxlength="12"')}</div><div class="two">${field('step', 'Dilute each step by', 'inputmode="decimal"')}${count('count', 'Number of doses', 3, 24)}</div>` : ''}
      </fieldset>
      ${K.genes ? `<fieldset><legend>Which genes?</legend>${nameList('genes', 'Gene', 1, 12)}<p class="lab">Reference genes</p>${nameList('refs', 'Reference gene', 0, 6)}</fieldset>` : ''}
      <fieldset class="choices"><legend>How will you repeat it?</legend>
        ${Object.entries(P.UNITS).map(([k, t]) => `<label class="tick"><input type="radio" name="unit" data-k="unit" value="${k}"${plan.unit === k ? ' checked' : ''}><span>${esc(t)}</span></label>`).join('')}
      </fieldset>
      <fieldset><legend>How many?</legend>
        <div class="two">${count('n', plan.unit === 'days' ? 'Independent runs' : P.isBroken(plan) ? 'Repeats' : m ? 'Animals or donors' : 'Samples per group', 1, 200)}${gel ? '' : count('wells', 'Wells per sample', 1, 12)}</div>
        ${size}
        ${plan.groups.length > 1 ? select('power', 'Chance of catching a real effect', [[80, '80%, the usual goal'], [90, '90%'], [95, '95%']]) : ''}
      </fieldset>
      <fieldset><legend>${gel ? 'Gel' : 'Plate'}</legend>
        ${select('vessel', 'Size', Object.entries(P.VESSELS).filter(([, v]) => !!v.gel === gel).map(([k, v]) => [k, v.name]))}
        ${select('order', 'Order', gel ? [['random', 'Random lanes'], ['ordered', 'In order']] : [['random', 'Every well at random'], ['together', 'Random, but keep repeats side by side'], ['ordered', 'In order, not random']])}
        ${K.standards ? `<div class="two">${count('levels', 'Standards', 0, 16)}${count('levelWells', 'Wells per standard', 1, 4)}</div>` : ''}
        ${gel || V.rows < 3 ? '' : tick('edge', 'Leave the outer wells for medium or buffer')}
      </fieldset>
      <fieldset><legend>Guard against bias</legend>
        ${['separate', 'same'].includes(plan.unit) ? tick('random', plan.unit === 'separate' ? 'Samples are assigned to groups at random' : 'The order of the conditions is random') : ''}
        ${tick('blind', 'Whoever measures does not know the group')}
      </fieldset>`;
  }

  function refocus(f) { // redraw the form without losing the place of the cursor
    const a = document.activeElement, inForm = a && $('form').contains(a), sel = inForm && ['k', 'n', 'b', 'l'].map(k => a.dataset[k] ? `[data-${k}="${a.dataset[k]}"]${a.dataset.i ? `[data-i="${a.dataset.i}"]` : ''}${a.type === 'radio' ? `[value="${a.value}"]` : ''}` : '').find(Boolean), top = $('form').scrollTop;
    f();
    $('form').scrollTop = top;
    if (sel) $('form').querySelector(sel)?.focus({ preventScroll: true });
  }

  /* ---------- plate ---------- */
  const drawOptions = b => ({ levels: plan.levels, doses: plan.ask === 'dose' ? plan.count : 1, samples: plan.unit === 'days' ? 1 : plan.n, controlIds: P.KINDS[plan.kind].controls.filter(c => c.wells).map(c => c.id), title: `Layout of ${plateName(b)}` });
  const plateName = b => plan.unit === 'days' && result.layout.plates.length === plan.n ? `Run ${b + 1}` : `${P.VESSELS[plan.vessel].gel ? 'Gel' : 'Plate'} ${b + 1}`;
  const keyItems = () => {
    const o = drawOptions(0), K = P.KINDS[plan.kind];
    return [...P.names(plan).map((g, i) => [D.COLORS[i], '', g]), ...K.controls.filter(c => c.wells && plan.controls[c.id]).map(c => { const i = o.controlIds.indexOf(c.id); return [D.CONTROL[i % 4], 'abcd'[i], c.name]; }),
      ...(K.standards && plan.levels ? [['#51646a', 'S', 'Standards, highest first']] : []), ...(K.gel ? [['#8c9da1', 'L', 'Size ladder']] : [])];
  };
  const keyHtml = () => keyItems().map(([c, t, n]) => `<li>${D.dot(c, t)}${esc(n)}</li>`).join('');

  function drawPlate() {
    const l = result.layout;
    $('plateActions').hidden = !!l.error;
    if (l.error) {
      $('plates').innerHTML = ''; $('key').innerHTML = ''; $('well').textContent = ''; $('summary').textContent = '';
      $('plate').innerHTML = `<p class="nope">${esc(l.error)}</p>`;
      return;
    }
    plate = Math.min(plate, l.plates.length - 1);
    $('plates').innerHTML = l.plates.length === 1 ? `<p>${l.V.name}</p>` : l.plates.map((_, b) => `<button type="button" role="tab" data-plate="${b}" aria-selected="${b === plate}" tabindex="${b === plate ? 0 : -1}">${plateName(b)}</button>`).join('');
    $('plate').innerHTML = D.plate(l.plates[plate], l.V, drawOptions(plate));
    $('key').innerHTML = keyHtml();
    $('summary').textContent = result.summary;
    $('well').textContent = hint();
  }
  const hint = () => plan.ask === 'dose' ? `Big numbers show the dose, 1 is the highest.${plan.unit !== 'days' && plan.n > 1 ? ' Small numbers show the independent sample.' : ''} Point at a well to see which wells belong together.` : 'Numbers show the independent sample. Point at a well to see which wells belong together.';

  function describe(b, r, c) {
    const l = result.layout, w = l.plates[b][r][c], at = P.wellName(l.V, r, c);
    if (!w) return `${at}: empty`;
    if (w.type === 'edge') return `${at}: medium or buffer only`;
    const same = l.plates[b].flat().filter(v => D.family(v) === D.family(w)).length, wells = l.V.gel ? '' : `, ${P.plural(same, 'well')}`;
    if (w.type !== 'sample') return `${at}: ${w.label}${w.gene ? ` (${w.gene})` : ''}${w.type === 'ladder' ? '' : wells}`;
    const unit = { separate: 'sample', same: 'animal or donor', days: 'run', ownday: 'repeat', oneculture: 'repeat' }[plan.unit];
    return `${at}: ${w.label}${w.dose ? `, ${+w.dose.toPrecision(3)} ${plan.unitName}` : ''}${w.gene ? `, ${w.gene}` : ''}, ${unit} ${w.sample + 1}${wells}${same > 1 && !P.isBroken(plan) ? ' but only 1 independent sample' : ''}`;
  }
  function point(e) {
    const g = e.target.closest?.('.w'), svg = $('plate').querySelector('svg');
    if (!svg) return;
    svg.querySelectorAll('.on').forEach(x => x.classList.remove('on'));
    svg.classList.toggle('pick', !!(g && g.dataset.f));
    if (!g) { $('well').textContent = hint(); return; }
    if (g.dataset.f) svg.querySelectorAll(`[data-f="${CSS.escape(g.dataset.f)}"]`).forEach(x => x.classList.add('on'));
    $('well').textContent = describe(plate, +g.dataset.r, +g.dataset.c);
  }

  /* ---------- review ---------- */
  const MARK = { stop: '<svg width="18" height="18" viewBox="0 0 18 18" role="img" aria-label="Must fix"><path d="M5.5 1h7L17 5.5v7L12.5 17h-7L1 12.5v-7z" fill="#b3203c"/><path d="M9 4.6v5.2M9 12v1.6" stroke="#fff" stroke-width="2"/></svg>',
    warn: '<svg width="18" height="18" viewBox="0 0 18 18" role="img" aria-label="Should fix"><path d="M9 1.5L17.3 16.5H.7z" fill="#d99a00"/><path d="M9 6.5v5M9 13v1.6" stroke="#17262b" stroke-width="1.8"/></svg>',
    tip: '<svg width="18" height="18" viewBox="0 0 18 18" role="img" aria-label="Good to know"><circle cx="9" cy="9" r="7" fill="none" stroke="#51646a" stroke-width="1.6"/><path d="M9 8v5M9 5v1.6" stroke="#51646a" stroke-width="1.8"/></svg>' };
  const link = s => s ? ` <a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.text)}</a>` : '';

  function verdict() {
    const s = result.size, n = plan.n, unit = plan.unit === 'days' ? P.plural(n, 'run') : P.isMatched(plan) ? P.plural(n, 'animal or donor', 'animals or donors') : `${P.plural(n, 'sample')} per group`;
    if (s.status === 'broken') return plan.unit === 'ownday' ? '<p class="say">This design cannot answer your question.</p><p class="help">More repeats will not change that. See below how to fix it.</p>' : '<p class="say">This design gives you n = 1.</p><p class="help">More wells will not change that. See below how to fix it.</p>';
    if (s.status === 'single') return `<p class="say">${unit[0].toUpperCase() + unit.slice(1)}, nothing to compare.</p><p class="help">The more independent samples you have, the narrower the confidence interval gets.</p>`;
    if (s.status === 'unsupported') return '<p class="say">Sample size not calculated.</p><p class="help">Triplicate cannot calculate it for yes or no answers from matched samples.</p>';
    if (s.status !== 'ok') return `<p class="say">Is ${unit} enough?</p><p class="help">${s.status === 'invalid' ? esc(s.message) : 'Fill in the two numbers under "How many?" and the answer appears here.'}</p>`;
    const pc = v => v > 0.995 ? 'over 99%' : v < 0.01 ? 'under 1%' : `${Math.round(v * 100)}%`;
    return `<p class="say">With ${unit}, your chance of catching ${esc(s.what)} is ${pc(s.power)}.</p>
      <div class="chart" role="group" aria-label="Chance of catching the effect for each n. Choose a bar to use that n."><div class="goal"></div>${s.curve.map(c => `<button type="button" data-use="${c.n}" aria-pressed="${c.n === n}" aria-label="n = ${c.n}: ${pc(c.power)}" title="n = ${c.n}: ${pc(c.power)}"><i></i></button>`).join('')}</div>
      <div class="ns" aria-hidden="true">${s.curve.map(c => `<span${c.n === n ? ' class="now"' : ''}>${c.n}</span>`).join('')}</div>
      <p class="help">${s.suggest === null ? `No n up to ${s.max} reaches ${plan.power}%.` : s.suggest === n ? `n = ${n} is the smallest that reaches ${plan.power}%${n === 3 ? ' and gives you at least 3' : ''}.` : `n = ${s.suggest} is enough for ${plan.power}%.`} Click a bar to use that n.</p>`;
  }

  function drawReview() {
    const r = result, K = P.KINDS[plan.kind];
    $('verdict').innerHTML = verdict();
    // sizes are set from script because the page's security policy blocks inline styles in markup
    if (r.size.status === 'ok') {
      $('verdict').querySelectorAll('.chart i').forEach((b, i) => { b.style.height = `${Math.max(1, r.size.curve[i].power * 100)}%`; });
      const g = $('verdict').querySelector('.goal'); g.style.bottom = `${plan.power}%`; g.innerHTML = `<span>${plan.power}%</span>`;
    }
    const group = (lv, title) => { const a = r.checks.filter(c => lv.includes(c.level)); return a.length ? `<h2>${title}</h2><ul>${a.map(c => `<li>${MARK[c.level]}<b>${esc(c.title)}</b><p>${esc(c.text)}${link(c.source)}</p></li>`).join('')}</ul>` : ''; };
    const serious = group(['stop', 'warn'], 'Fix before you start');
    $('fixes').innerHTML = (serious || '<h2>Nothing left to fix</h2>') + group(['tip'], 'Worth doing');
    $('controls').innerHTML = `<h2>Controls</h2><ul>${K.controls.map(c => `<li><label class="tick"><input type="checkbox" data-c="${c.id}"${plan.controls[c.id] ? ' checked' : ''}><span><b>${esc(c.name)}</b><span>${esc(c.why)}</span></span></label></li>`).join('')}</ul>`;
    $('test').innerHTML = `<h2>${esc(r.test.name)}</h2><p>${esc(r.test.how)}</p>${plan.wells > 1 && !K.gel && !P.isBroken(plan) && plan.ask !== 'dose' ? `<p>Average the ${plan.wells} wells of each sample first. Your n is ${plan.n}, not ${plan.n * plan.wells}.</p>` : ''}${r.test.halfmax ? '<p>You can run this in Halfmax, our free curve fitting and stats tool.</p>' : ''}`;
    const ok = !P.isBroken(plan) && !r.layout.error;
    $('methods').innerHTML = `<h2>For your methods section</h2><p class="body">${esc(r.methods)}</p>${ok ? '<button type="button" data-do="copy">Copy text</button>' : ''}`;
  }

  function update(form) {
    result = P.evaluate(plan);
    if (form) refocus(drawForm);
    drawPlate(); 
    const a = document.activeElement, keep = a && $('review').contains(a) ? (a.dataset.c ? `[data-c="${a.dataset.c}"]` : a.dataset.use ? `[data-use="${a.dataset.use}"]` : '') : '', top = $('review').scrollTop;
    drawReview();
    $('review').scrollTop = top;
    if (keep) $('review').querySelector(keep)?.focus({ preventScroll: true });
    document.title = `${plan.title || 'Untitled plan'} - Triplicate`;
    desktop?.setDirty(JSON.stringify(plan) !== saved);
  }
  function load(p) { plan = p; saved = JSON.stringify(p); plate = 0; $('title').value = plan.title; $('form').scrollTop = 0; $('review').scrollTop = 0; update(true); }

  /* ---------- actions ---------- */
  let toastTimer;
  function toast(t) { $('toast').textContent = t; $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, 4000); }
  const fileName = ext => `${(plan.title || 'plan').replace(/[^\p{L}\p{N} _-]+/gu, '').trim().slice(0, 60) || 'plan'}.${ext}`;
  async function save(name, text, type) {
    if (desktop) { try { const p = await desktop.save(name, text); if (p) toast(`Saved ${p}`); return !!p; } catch (e) { toast(`Could not save: ${e.message}`); return false; } }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    toast(`Saved ${name} to your downloads`);
    return true;
  }
  function read(text) { try { load(P.restore(JSON.parse(text))); } catch (e) { toast(e instanceof SyntaxError ? 'This file is not a Triplicate plan.' : e.message); } }
  const discard = () => JSON.stringify(plan) === saved || window.confirm('Your changes to this plan are not saved. Continue without saving?');

  function sheet() {
    const l = result.layout, r = result, K = P.KINDS[plan.kind];
    $('sheet').innerHTML = `<h1>${esc(plan.title || 'Untitled plan')}</h1><p>${esc(K.name)}. ${esc(r.summary)}.</p>
      ${r.checks.some(c => c.level !== 'tip') ? `<h2>Still to fix</h2><ul>${r.checks.filter(c => c.level !== 'tip').map(c => `<li>${esc(c.title)}</li>`).join('')}</ul>` : ''}
      <h2>Controls</h2><ul>${K.controls.filter(c => plan.controls[c.id]).map(c => `<li>${esc(c.name)}</li>`).join('') || '<li>None chosen</li>'}</ul>
      <h2>Analysis</h2><p>${esc(r.test.name)}. ${esc(r.test.how)}</p><h2>Methods text</h2><p>${esc(r.methods)}</p>
      ${l.error ? '' : l.plates.map((p, b) => `<div class="page"><h2>${plateName(b)}</h2>${D.plate(p, l.V, drawOptions(b))}<ul class="key">${keyHtml()}</ul></div>`).join('')}`;
  }
  const actions = {
    new() { if (discard()) load(P.defaults(plan.kind)); },
    async open() { if (!discard()) return; if (desktop) { const t = await desktop.open(); if (t !== null) read(t); } else $('file').click(); },
    async save() { const s = JSON.stringify(plan); if (await save(fileName('json'), JSON.stringify(plan, null, 2), 'application/json')) { saved = s; desktop?.setDirty(JSON.stringify(plan) !== saved); } },
    csv() { if (!result.layout.error) save(fileName('csv'), P.csv(plan, result.layout), 'text/csv'); else toast('There is no layout to save yet.'); },
    print() { sheet(); window.print(); },
    shuffle() { plan.seed = plan.seed % 999999 + 1; update(false); },
    example() { if (discard()) load(structuredClone(EXAMPLE)); },
    contact() { if (!$('contact').open) $('contact').showModal(); },
    closeContact() { $('contact').close(); },
    async copyAddress() { try { await navigator.clipboard.writeText(P.CONTACT.email); $('contact').close(); toast(`Copied ${P.CONTACT.email}`); } catch { getSelection().selectAllChildren($('contact').querySelector('.address')); } },
    async copy() { try { await navigator.clipboard.writeText(result.methods); toast('Copied the methods text'); } catch { getSelection().selectAllChildren($('methods').querySelector('.body')); toast('Press Ctrl+C to copy the selected text'); } }
  };

  /* ---------- events ---------- */
  document.addEventListener('click', e => { const b = e.target.closest('[data-do]'); if (b) actions[b.dataset.do](); });
  $('file').addEventListener('change', async () => { const f = $('file').files[0]; $('file').value = ''; if (f) read(await f.text()); });
  $('title').addEventListener('input', () => { plan.title = $('title').value; document.title = `${plan.title || 'Untitled plan'} - Triplicate`; desktop?.setDirty(JSON.stringify(plan) !== saved); });
  $('form').addEventListener('submit', e => e.preventDefault());
  $('form').addEventListener('input', e => {
    const d = e.target.dataset, v = e.target.value;
    if (d.l) { plan[d.l][+d.i] = v; update(false); }
    else if (d.n) { const n = Math.round(Number(v)); if (v !== '' && n >= +e.target.min && n <= +e.target.max) { plan[d.n] = n; update(false); } }
    else if (d.b) { plan[d.b] = e.target.checked; update(false); }
    else if (d.k === 'kind') { const keep = plan; plan = { ...P.defaults(v), title: keep.title, groups: keep.groups, unit: keep.unit, diff: keep.diff, sd: keep.sd, power: keep.power, n: keep.n, random: keep.random, blind: keep.blind }; update(true); }
    else if (d.k) { plan[d.k] = d.k === 'power' ? +v : v; update(['ask', 'outcome', 'unit', 'vessel'].includes(d.k)); }
  });
  $('form').addEventListener('change', e => { const k = e.target.dataset.n; if (k) e.target.value = plan[k]; }); // put back the last usable number
  $('form').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.add) { plan[b.dataset.add].push(''); update(true); [...$('form').querySelectorAll(`[data-l="${b.dataset.add}"]`)].pop().focus(); }
    if (b.dataset.remove) { plan[b.dataset.remove].splice(+b.dataset.i, 1); update(true); }
  });
  $('review').addEventListener('click', e => { const b = e.target.closest('[data-use]'); if (b) { plan.n = +b.dataset.use; update(true); } });
  $('review').addEventListener('change', e => { const c = e.target.dataset.c; if (c) { plan.controls[c] = e.target.checked; update(false); } });
  $('plates').addEventListener('click', e => { const b = e.target.closest('[data-plate]'); if (b) { plate = +b.dataset.plate; drawPlate(); } });
  $('plates').addEventListener('keydown', e => {
    const to = { ArrowRight: plate + 1, ArrowLeft: plate - 1 }[e.key], n = result.layout.plates?.length || 0;
    if (to === undefined || n < 2) return;
    plate = (to + n) % n; drawPlate(); $('plates').querySelector('[aria-selected=true]').focus();
  });
  $('plate').addEventListener('pointermove', point);
  $('plate').addEventListener('pointerdown', point);
  $('plate').addEventListener('pointerleave', point);
  $('mail').href = P.CONTACT.url;
  if (desktop) $('mail').target = '_blank'; // the desktop window hands it to the mail program
  window.addEventListener('beforeprint', sheet);
  document.addEventListener('keydown', e => { if (!desktop && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey) { const a = { s: 'save', o: 'open', p: 'print' }[e.key.toLowerCase()]; if (a) { e.preventDefault(); actions[a](); } } });
  if (desktop) desktop.onCommand(c => actions[c]?.());
  else window.addEventListener('beforeunload', e => { if (JSON.stringify(plan) !== saved) e.preventDefault(); });
  load(plan);
})();
