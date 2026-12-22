// Copyright 2026 Biomathica. Licensed under the Apache License, Version 2.0.
// Draws the plate or gel to scale. Colour always means an experimental group; controls stay grey.
(function (root) {
  'use strict';
  const COLORS = ['#6a3fa0', '#d99a00', '#2f7fc1', '#d6405a', '#12856f', '#96562a'];
  const INK = '#17262b', BODY = '#f7faf9', WALL = '#9fb1b5';
  const CONTROL = ['#dfe6e7', '#c3ced0', '#a7b5b8', '#8c9da1'];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const mix = (h, t) => '#' + rgb(h).map(v => Math.round(255 + (v - 255) * t).toString(16).padStart(2, '0')).join('');
  const lum = h => { const [r, g, b] = rgb(h).map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const inkOn = h => lum(h) > 0.22 ? INK : '#fff';

  function look(w, o) {
    if (!w || w.type === 'edge') return { fill: 'none' };
    if (w.type === 'ladder') return { fill: '#8c9da1', text: 'L' };
    if (w.type === 'standard') return { fill: mix('#51646a', 0.72 - 0.6 * w.level / Math.max(1, o.levels)), text: `S${w.level + 1}` };
    if (w.type === 'control') return { fill: CONTROL[Math.max(0, o.controlIds.indexOf(w.id)) % 4], text: 'abcd'[Math.max(0, o.controlIds.indexOf(w.id))] };
    const base = COLORS[w.group];
    const fill = o.doses > 1 ? mix(base, 1 - 0.82 * w.di / (o.doses - 1)) : base;
    return { fill, text: o.doses > 1 ? String(w.di + 1) : String(w.sample + 1) };
  }
  // second line in a well: the gene, or the independent sample when the main number is the dose
  const sub = (w, o) => w.gene ? w.gene.slice(0, 6) : w.type === 'sample' && o.doses > 1 && o.samples > 1 ? String(w.sample + 1) : '';
  // wells that belong to the same independent sample (or the same control or standard)
  const family = w => !w || w.type === 'edge' ? '' : w.type === 'sample' ? `s${w.group}.${w.sample}.${w.di}.${w.ge}` : w.type === 'control' ? `c${w.id}.${w.gene}` : w.type === 'standard' ? `t${w.level}` : 'ladder';

  // o: {levels, doses, controlIds, name(r, c), describe(w, r, c)}
  function plate(cells, V, o) {
    return V.gel ? gel(cells, V, o) : wells(cells, V, o);
  }
  function wells(cells, V, o) {
    // SBS footprint 127.76 x 85.48 mm; 9 mm between wells on a 96-well plate
    const W = 127.76, H = 85.48, pitch = Math.min(108 / V.cols, 72 / V.rows), R = pitch * 0.42;
    const x0 = (W + 3) / 2 - pitch * (V.cols - 1) / 2, y0 = (H + 3) / 2 - pitch * (V.rows - 1) / 2;
    const f = Math.min(3.3, pitch * 0.42), out = [];
    out.push(`<path d="M7 .6H${W - 2.6}a2 2 0 0 1 2 2V${H - 2.6}a2 2 0 0 1-2 2H2.6a2 2 0 0 1-2-2V7z" fill="${BODY}" stroke="${WALL}" stroke-width=".5"/>`);
    out.push(`<path d="M8.4 2.4H${W - 3.4}a1 1 0 0 1 1 1V${H - 3.4}a1 1 0 0 1-1 1H3.4a1 1 0 0 1-1-1V8.4z" fill="none" stroke="#d3dedf" stroke-width=".35"/>`);
    const skip = V.cols > 12 ? 1 : 0;
    for (let c = 0; c < V.cols; c++) if (!skip || c % 2 === 0) out.push(`<text x="${x0 + c * pitch}" y="${y0 - R - 1.5}" text-anchor="middle" font-size="${Math.max(2.4, f)}" fill="#51646a">${c + 1}</text>`);
    for (let r = 0; r < V.rows; r++) if (!skip || r % 2 === 0) out.push(`<text x="${x0 - R - 2.4}" y="${y0 + r * pitch + Math.max(2.4, f) * 0.36}" text-anchor="middle" font-size="${Math.max(2.4, f)}" fill="#51646a">${String.fromCharCode(65 + r)}</text>`);
    cells.forEach((row, r) => row.forEach((w, c) => {
      const x = x0 + c * pitch, y = y0 + r * pitch, l = look(w, o), fam = family(w), T = Math.min(pitch * 0.4, 5.5);
      let s = `<circle cx="${x}" cy="${y}" r="${R}" fill="${BODY}" stroke="${WALL}" stroke-width="${Math.min(0.45, pitch * 0.05)}"/>`;
      if (w && w.type === 'edge') s += `<path d="M${x - R * 0.42} ${y + R * 0.42}L${x + R * 0.42} ${y - R * 0.42}" stroke="#b9c7ca" stroke-width=".4"/>`;
      else if (w) s += `<circle cx="${x}" cy="${y}" r="${R * 0.86}" fill="${l.fill}"/>${pitch > 4 ? `<text x="${x}" y="${y + T * (sub(w, o) ? 0.1 : 0.36)}" text-anchor="middle" font-size="${T}" font-weight="600" fill="${inkOn(l.fill)}">${esc(l.text)}</text>${sub(w, o) ? `<text x="${x}" y="${y + R * 0.6}" text-anchor="middle" font-size="${R * 0.5}" font-stretch="62%" fill="${inkOn(l.fill)}">${esc(sub(w, o))}</text>` : ''}` : ''}`;
      out.push(`<g class="w" data-r="${r}" data-c="${c}" data-f="${fam}">${s}</g>`);
    }));
    return `<svg viewBox="-1 -1 ${W + 2} ${H + 2}" role="img" aria-label="${esc(o.title)}" font-family="Archivo, Arial, sans-serif">${out.join('')}</svg>`;
  }
  function gel(cells, V, o) {
    const W = 127.76, H = 70, pitch = 116 / V.cols, x0 = (W - 116) / 2 + pitch / 2, w1 = pitch * 0.72, out = [];
    out.push(`<path d="M.6 .6H${W - .6}V${H - .6}H.6z" fill="${BODY}" stroke="${WALL}" stroke-width=".5"/>`);
    cells[0].forEach((w, c) => {
      const x = x0 + c * pitch, l = look(w, o);
      let s = `<rect x="${x - pitch / 2}" y="2" width="${pitch}" height="${H - 4}" fill="${BODY}"/><text x="${x}" y="7" text-anchor="middle" font-size="3.2" fill="#51646a">${c + 1}</text>`;
      s += `<path d="M${x - w1 / 2} 10v7h${w1}v-7" fill="${w ? l.fill : 'none'}" stroke="${WALL}" stroke-width=".4"/>`;
      if (w) s += `<text x="${x}" y="15" text-anchor="middle" font-size="3.6" font-weight="600" fill="${inkOn(l.fill)}">${esc(l.text)}</text>`;
      if (w && w.type === 'ladder') [24, 30, 36.5, 44, 53, 61].forEach(y => { s += `<path d="M${x - w1 * 0.36} ${y}h${w1 * 0.72}" stroke="#8c9da1" stroke-width=".9"/>`; });
      else if (w) s += `<path d="M${x} 21V${H - 5}" stroke="${w.type === 'sample' ? l.fill : '#c3ced0'}" stroke-width=".7"/>`;
      out.push(`<g class="w" data-r="0" data-c="${c}" data-f="${family(w)}">${s}</g>`);
    });
    return `<svg viewBox="-1 -1 ${W + 2} ${H + 2}" role="img" aria-label="${esc(o.title)}" font-family="Archivo, Arial, sans-serif">${out.join('')}</svg>`;
  }
  const dot = (fill, text = '') => `<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="7.5" fill="${fill}" stroke="#7f9297" stroke-width=".8"/>${text ? `<text x="8" y="11.6" text-anchor="middle" font-size="10" font-weight="600" fill="${inkOn(fill)}">${text}</text>` : ''}</svg>`;

  root.Draw = { plate, dot, look, family, esc, COLORS, CONTROL };
})(self);
