import * as core from './core.js';
import { createRenderer } from './render.js';
import { PAINTINGS, PIGMENTS, SOURCES, LIGHTS } from './content.js';

const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c !== null && c !== undefined));
  return node;
};
const link = (key) => el('a', { href: SOURCES[key].url, textContent: SOURCES[key].short });

const state = {
  painting: 0,
  close: false,
  mode: 'history',
  model: 'glaze', // 'glaze' (Kubelka-Munk) or 'blend' (simple sRGB mix comparison)
  faded: 0, // 0 = largest hypothesized colour change, 1 = museum photo
  split: 0.5,
  lux: 50, // left of the line
  otherLux: 5000, // right of the line; 0 = the museum photo
  uv: true,
  years: 50,
  case: 'mid',
  layers: {}, // per painting and layer: on, strength factor, pigment
};

let spectra, views, renderer, images;
const losses = new Map();
const lossFor = (colorant) => {
  if (!losses.has(colorant)) losses.set(colorant, core.noticeableLoss(core.curve[colorant]()));
  return losses.get(colorant);
};

const painting = () => PAINTINGS[state.painting];
const settings = (layer) => {
  const key = `${painting().id}.${layer.key}`;
  return (state.layers[key] ??= { on: true, factor: 1, pigment: layer.pigment });
};

// Which colorant curve a layer uses now (a "lightfast" stand-in keeps the original shade).
const colorantOf = (layer) => {
  if (layer.kind === 'paint') return layer.colorant;
  const chosen = state.mode === 'light' ? settings(layer).pigment : layer.pigment;
  return PIGMENTS[chosen].colorant ?? PIGMENTS[layer.pigment].colorant;
};

// Fraction of the original colorant in this layer that is present now.
function fraction(layer, which = state.case, lux = state.lux) {
  if (state.mode === 'history') return 1 - state.faded;
  if (layer.kind === 'paint') return 1; // no sourced light rate: held as painted
  const pigment = PIGMENTS[settings(layer).pigment];
  const dose = core.doseMlxh(lux, state.years);
  return core.remaining(dose, pigment.sensitivity, !state.uv, lossFor(colorantOf(layer)))[which];
}

const strengths = (lux = state.lux) =>
  [0, 1].map((i) => {
    const layer = painting().layers[i];
    return settings(layer).on ? fraction(layer, state.case, lux) : 0;
  });
const twoLights = () => state.mode === 'light' && state.otherLux > 0;
const lightName = (lux) => LIGHTS.find((l) => l.lux === lux).name;

const lutCache = new Map();
function lutFor(layer, modelOverride = null) {
  const amount = layer.amount * settings(layer).factor;
  const activeModel = modelOverride ?? (state.mode === 'history' ? state.model : 'glaze');
  const spec = { kind: activeModel === 'blend' ? 'blend' : layer.kind, baseKind: layer.kind, colorant: colorantOf(layer) };
  const key = `${spec.kind}:${spec.baseKind}:${spec.colorant}:${amount.toFixed(3)}`;
  if (!lutCache.has(key)) lutCache.set(key, core.buildLut(spectra, spec, amount));
  return lutCache.get(key);
}

const uploaded = [null, null];
function draw() {
  if (!images) return;
  painting().layers.forEach((layer, i) => {
    const lut = lutFor(layer);
    if (uploaded[i] !== lut) {
      renderer.setLut(i, lut);
      uploaded[i] = lut;
    }
  });
  renderer.draw(strengths(), state.split, twoLights() ? strengths(state.otherLux) : [0, 0]);
  const d = $('divider');
  d.style.left = `${state.split * 100}%`;
  d.hidden = state.split <= 0.005 || state.split >= 0.995;
  $('leftTag').hidden = state.split < 0.25;
  $('rightTag').hidden = state.split > 0.75;
}

// ---------- Typical colour of each area, for swatches and text ----------

const typical = new Map();
function typicalColour(index) {
  const key = `${painting().id}.${state.close}.${index}`;
  if (!typical.has(key)) {
    const [photo, mask] = images.shown;
    const layer = painting().layers[index];
    const baseLut = core.buildLut(spectra, { kind: layer.kind, colorant: layer.colorant ?? layer.pigment }, layer.amount);
    const w = 300, h = Math.round((w * photo.naturalHeight) / photo.naturalWidth);
    const canvas = el('canvas', { width: w, height: h });
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(mask, 0, 0, w, h);
    const m = ctx.getImageData(0, 0, w, h).data;
    ctx.drawImage(photo, 0, 0, w, h);
    const p = ctx.getImageData(0, 0, w, h).data;
    // Pick the most visibly shifted twentieth of masked pixels, so the swatch shows the change itself.
    const hits = [];
    for (let i = 0; i < m.length; i += 4) {
      const wMask = m[i + index];
      if (wMask <= 25) continue;
      const rgb = [p[i] / 255, p[i + 1] / 255, p[i + 2] / 255];
      const out = core.sampleLut(baseLut, rgb, wMask / 255);
      const diff = Math.hypot(out[0] - rgb[0], out[1] - rgb[1], out[2] - rgb[2]);
      hits.push({ rgb, w: wMask / 255, diff });
    }
    hits.sort((a, b) => a.diff - b.diff);
    const top = hits.slice(Math.floor(hits.length * 0.95));
    const sum = [0, 0, 0];
    let weight = 0;
    for (const hPixel of top) {
      for (let c = 0; c < 3; c++) sum[c] += core.toLinear(hPixel.rgb[c]);
      weight += hPixel.w;
    }
    typical.set(key, {
      today: sum.map((v) => core.toGamma(v / Math.max(top.length, 1))),
      weight: weight / Math.max(top.length, 1),
    });
  }
  return typical.get(key);
}

const colourAt = (index, share, modelOverride = null) => {
  const layer = painting().layers[index];
  const t = typicalColour(index);
  return core.sampleLut(lutFor(layer, modelOverride), t.today, t.weight * share);
};
const css = (rgb) => `rgb(${rgb.map((v) => Math.round(v * 255)).join(' ')})`;
const chip = (rgb, caption) => {
  const box = el('span', { className: 'chip' });
  box.style.background = css(rgb);
  return el('figure', { className: 'swatch' }, box, el('figcaption', {}, el('span', { textContent: caption }), el('b', { textContent: core.colourName(rgb) })));
};
const percent = (v) => (v > 0 && v < 0.01 ? 'under 1%' : `${Math.round(v * 100)}%`);
// "86% left (62% to 95%)", or just "under 1% left" when the range adds nothing.
const leftText = ({ low, mid, high }) => {
  const [a, b, c] = [low, mid, high].map(percent);
  return `${b} left${a === b && b === c ? '' : ` (${a} to ${c})`}`;
};

// ---------- The report ----------

function renderLabel() {
  const p = painting();
  $('label').replaceChildren(
    el('p', { className: 'artist', textContent: p.artist }),
    el('h2', {}, el('cite', { textContent: p.title }), `, ${p.date}`),
    el('p', { className: 'lede', textContent: p.summary }),
    el('p', { className: 'assume' }, el('b', { textContent: 'Our biggest assumption: ' }), p.assume),
    el('p', { className: 'found' }, 'Research: ', link(p.source), p.credit2 ? `. ${p.credit2}` : ''),
    el('details', {}, el('summary', { textContent: 'About the painting' }), el('dl', { className: 'record' },
      ...[['Medium', p.medium], ['Museum', p.museum], ['Accession no.', p.accession], ['Credit', p.credit], ['Image', p.licence]]
        .flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: v })]),
      el('dt', { textContent: 'Record' }), el('dd', {}, el('a', { href: p.link, textContent: 'Museum page' })))),
  );
}

function renderLayers() {
  $('layers').replaceChildren(...painting().layers.map((layer, i) => {
    const s = settings(layer);
    const toggle = el('input', { type: 'checkbox', checked: s.on, id: `on${i}` });
    toggle.onchange = () => { s.on = toggle.checked; update(); };
    const strength = el('input', { type: 'range', min: 40, max: 160, step: 10, value: s.factor * 100, id: `strength${i}` });
    strength.oninput = () => { s.factor = strength.value / 100; update(); };
    let pigment = null;
    if (state.mode === 'light' && layer.kind === 'glaze') {
      const yellow = layer.pigment === 'yellowlake';
      const options = yellow ? ['yellowlake', 'steadyYellow'] : ['eosin', 'brazilwood', 'madder', 'steadyRed'];
      const select = el('select', { id: `pigment${i}` }, ...options.map((key) =>
        el('option', { value: key, textContent: PIGMENTS[key].name + (key === layer.pigment ? ' (as used)' : ''), selected: key === s.pigment })));
      select.onchange = () => { s.pigment = select.value; update(); };
      pigment = el('label', { className: 'pick' }, 'Paint this area with ', select);
    }
    return el('section', { className: 'layer' },
      el('h3', {}, el('label', { className: 'check' }, toggle, ` ${layer.name}`)),
      el('div', { className: 'pair', id: `pair${i}` }),
      el('p', { className: 'chip-note', textContent: 'Swatches use the spots in this area that change most.' }),
      el('p', { className: 'left-note', id: `left${i}` }),
      pigment,
      el('h4', { textContent: 'What changed' }), el('p', { textContent: layer.changed }),
      el('h4', { textContent: 'How we know' }), el('p', { textContent: layer.know }),
      el('h4', { textContent: 'How sure we are' }),
      el('ul', { className: 'sure' }, ...layer.sure.map(([kind, text]) =>
        el('li', {}, el('span', { className: `mark ${kind}`, textContent: { measured: 'Measured', estimate: 'Estimate', direction: 'Direction only' }[kind] }), ' ', el('span', { textContent: text })))),
      el('label', { className: 'strength' }, 'Our estimate of strength: try weaker or stronger ', strength));
  }));
}

// Swatches, percentages and the spoken description. Cheap enough to redo on every change.
function renderResults() {
  if (!images) return;
  const spoken = [];
  painting().layers.forEach((layer, i) => {
    const s = settings(layer);
    const share = s.on ? fraction(layer) : 0;
    const now = colourAt(i, share);
    const start = colourAt(i, s.on ? 1 : 0);
    const today = typicalColour(i).today;
    const share2 = s.on ? fraction(layer, state.case, state.otherLux || state.lux) : 0;
    $(`pair${i}`).replaceChildren(...(twoLights()
      ? [chip(start, 'New'), chip(now, lightName(state.lux)), chip(colourAt(i, share2), lightName(state.otherLux))]
      : [chip(start, 'Possible earlier colour'), ...(state.faded > 0 && state.faded < 1 ? [chip(now, 'On screen')] : []), chip(today, 'Today')]));
    let note = '';
    if (state.mode === 'light') {
      if (layer.kind === 'paint') {
        note = 'Held at the estimated starting colour. No light-based rate is available for this chemical change.';
      } else {
        const left = (lux) => `${lightName(lux)}: ${leftText(Object.fromEntries(['low', 'mid', 'high'].map((which) => [which, fraction(layer, which, lux)])))}.`;
        note = state.years === 0 ? 'New paint: nothing has faded yet. Move the years slider.' : `After ${plainYears()}. ${left(state.lux)} ${twoLights() ? left(state.otherLux) : ''} Light sensitivity: ${core.SENSITIVITY[PIGMENTS[s.pigment].sensitivity].label}.`;
      }
    }
    $(`left${i}`).textContent = note;
    spoken.push(`${layer.area}: ${core.colourName(now)}${state.mode === 'history' ? `, today ${core.colourName(today)}` : ''}`);
  });
  const lead = state.mode === 'history'
    ? `Colour preview with ${Math.round((1 - state.faded) * 100)} percent of the ${state.model === 'blend' ? 'simple sRGB mix' : 'simulated addition'} applied.`
    : `After ${plainYears()} at ${state.lux} lux.`;
  if (state.mode === 'history') {
    const first = painting().layers[0], s0 = settings(first), share0 = s0.on ? fraction(first) : 0;
    const today0 = typicalColour(0).today, km0 = colourAt(0, share0, 'glaze'), bl0 = colourAt(0, share0, 'blend');
    const deKm = core.deltaE(core.rgbToLab(today0), core.rgbToLab(km0));
    const deBl = core.deltaE(core.rgbToLab(today0), core.rgbToLab(bl0));
    const deGap = core.deltaE(core.rgbToLab(km0), core.rgbToLab(bl0));
    $('modelDiff').textContent = `On ${first.area.toLowerCase()}: Kubelka-Munk shifts ${deKm.toFixed(1)} ΔE vs today; simple sRGB mix shifts ${deBl.toFixed(1)} ΔE (models disagree by ${deGap.toFixed(1)} ΔE).`;
  } else {
    $('modelDiff').textContent = '';
  }
  const message = `${lead} ${spoken.join('. ')}.`;
  clearTimeout(renderResults.timer);
  renderResults.timer = setTimeout(() => ($('status').textContent = message), 250);
  $('canvas').setAttribute('aria-label', `${painting().title} by ${painting().artist}. Left of the line: ${message} Right of the line: ${twoLights() ? `the same painting at ${state.otherLux} lux` : 'the museum photo'}.`);
  renderVerdict();
  renderSurvival();
}

// The answer in one sentence, for the first dye in this painting.
function renderVerdict() {
  const layer = painting().layers.find((l) => l.kind === 'glaze');
  const left = (lux) => `${percent(fraction(layer, state.case, lux)).replace(/^(?=\d)/, 'about ')} left ${LIGHTS.find((l) => l.lux === lux).place}`;
  const lead = { low: 'In the worst case, after', mid: 'After', high: 'In the best case, after' }[state.case];
  const chemical = painting().layers.some((l) => l.kind === 'paint') ? ' The bright highlights broke down chemically, so light does not change them here.' : '';
  $('verdict').textContent = state.mode !== 'light' ? '' : state.years === 0
    ? `Where would you hang it? Pick two rooms, then add years.${chemical}`
    : `${lead} ${plainYears()}, the ${layer.dye}: ${left(state.lux)}${twoLights() ? `, ${left(state.otherLux)}` : ''}.${chemical}`;
}

function wireSwatches(validation) {
  const data = validation.displayValidation;
  if (!data) { $('swatchTest').hidden = true; return; }
  const options = $('testId');
  for (const row of data.rows) options.append(new Option('No. ' + row.id, row.id));
  options.value = '10';
  const tables = {};
  const paint = (id, rgb) => {
    $(id).style.backgroundColor = 'rgb(' + rgb.map(v => Math.round(v * 255)).join(',') + ')';
  };
  function drawTest() {
    const row = data.rows.find(r => r.id === Number(options.value));
    const kind = $('testModel').value;
    const value = $('testStrength').valueAsNumber;
    tables[kind] ??= core.buildLut(spectra, { kind, baseKind: 'glaze', colorant: 'madder' }, 1);
    const guess = core.sampleLut(tables[kind], row.input, value / 100);
    const score = rgb => core.deltaE(core.rgbToLab(rgb), row.targetLab).toFixed(2);
    const initial = score(row.input), after = score(guess);
    paint('testExposed', row.input);
    paint('testGuess', guess);
    paint('testTarget', row.target);
    $('testAmount').textContent = value + '%';
    const verdict = +after < +initial ? 'Closer' : +after > +initial ? 'Further away' : 'No change at this precision';
    $('testScore').textContent = verdict + '. Error went from ' + initial + ' to ' + after + ' ΔE.';
    $('testPair').textContent = 'Keep ' + value + '% and try sample ' + (row.id === 10 ? 6 : 10);
  }
  $('testPair').onclick = () => { options.value = options.value === '10' ? '6' : '10'; drawTest(); };
  options.onchange = $('testModel').onchange = $('testStrength').oninput = drawTest;
  $('testFinding').textContent = 'We hid one sample at a time and chose the amount that worked best on the other ten. Both methods chose zero every time. The average error stayed at ' + data.unchanged.mean + ' ΔE.';
  drawTest();
}

// Move the sticky picture out of the way smoothly as the loan form
// reaches it. The loan input changes no pixel in the painting.
function clearPlanner() {
  const wall = document.querySelector('.wall');
  const loan = $('loan');
  const amount = $('survival').hidden || loan.hidden || innerWidth > 900 ? 0 :
    Math.min(wall.offsetHeight, Math.max(0, wall.offsetHeight + 16 - loan.getBoundingClientRect().top));
  wall.style.setProperty('--loan-shift', -amount + 'px');
}

function renderLoan() {
  const dim = Math.min(state.lux, state.otherLux), bright = Math.max(state.lux, state.otherLux);
  const days = $('days').valueAsNumber, hours = $('opening').valueAsNumber;
  const prior = $('priorDose').valueAsNumber;
  const annual = dim * core.HOURS_PER_YEAR;
  const num = n => n.toLocaleString('en-US');
  $('daysText').textContent = days + (days === 1 ? ' day' : ' days');
  $('openingText').textContent = hours + (hours === 1 ? ' hour' : ' hours');
  const setting = $('loanLux');
  const rooms = [dim, bright].join('/');
  if (setting.dataset.rooms !== rooms) {
    setting.dataset.rooms = rooms;
    setting.max = bright;
    setting.value = bright;
  }
  const lux = setting.valueAsNumber;
  const update = value => {
    setting.value = value;
    renderLoan();
    setting.focus({ preventScroll: true });
  };
  $('resetLight').hidden = lux === bright;
  $('resetLight').onclick = () => update(bright);
  $('fitLoan').hidden = $('fitLight').hidden = $('tryDim').hidden = true;
  $('dimCheck').textContent = '';
  $('loanBaseline').textContent = 'Choose a whole number from 1 to ' + num(bright) + ' lux.';
  if (!$('priorDose').validity.valid || !setting.validity.valid) {
    $('plan').textContent = !$('priorDose').validity.valid ?
      'Enter the earlier dose in whole lux-hours from 0 to 1,000,000,000.' :
      'Enter a whole lux value in the range above.';
    return;
  }
  const { budget, requested, maxDays, threshold, roomHours, viewingHours, gainedHours, totalHours } =
    core.compareLoan(dim, bright, lux, days, hours, prior);
  const over = requested > budget;
  const duration = n => num(n) + (n === 1 ? ' hour' : ' hours');
  const dose = n => num(n) + (n === 1 ? ' lux-hour' : ' lux-hours');
  $('loanBaseline').textContent = 'At the room’s ' + num(bright) + ' lux, ' + num(roomHours) +
    ' of ' + duration(totalHours) + (roomHours === 1 ? ' fits' : ' fit') + ' as full days.';
  const reference = 50 * totalHours;
  $('dimCheck').textContent = 'At 50 lux, the dim gallery example uses ' + dose(reference) +
    (reference <= budget ? ' and leaves ' + dose(budget - reference) + '.' :
      ', exceeding the remaining dose by ' + dose(reference - budget) + '.');
  $('tryDim').hidden = lux === 50 || budget === 0;
  $('tryDim').onclick = () => update(50);
  if (budget === 0) {
    $('plan').textContent = (prior > annual ? 'Earlier exposure is ' + dose(prior - annual) +
      ' over the comparison dose.' : 'The comparison dose is used up.') +
      ' No time remains for the original. Consider a reproduction.';
    return;
  }
  const access = gainedHours ? ' This keeps ' + duration(viewingHours) +
    ' open, a gain of ' + duration(gainedHours) + ' over the room light.' : '';
  const edge = threshold == null ? '' : ' For all ' + duration(totalHours) +
    ', the arithmetic ceiling is ' + num(threshold) + ' whole lux.';
  const minutes = Math.floor(budget * 60 / (lux * days));
  const fallback = threshold == null && over ? (minutes ?
    ' At this light, only ' + minutes + ' min a day would fit.' :
    ' Even 1 lux for these hours exceeds the budget. Try fewer hours or a reproduction.') : '';
  $('plan').textContent = num(requested) + ' of ' + dose(budget) + '. ' +
    (over ? num(requested - budget) + ' over budget.' : dose(budget - requested) + ' left.') +
    access + edge + fallback;
  if (threshold != null) {
    const crossing = lux === threshold;
    $('fitLight').hidden = false;
    $('fitLight').textContent = crossing ? 'Try ' + num(threshold + 1) + ' lux' :
      'Test ' + num(threshold) + ' lux';
    $('fitLight').onclick = () => update(threshold + (crossing ? 1 : 0));
  }
  $('fitLoan').hidden = !over || maxDays < 1;
  $('fitLoan').textContent = 'Shorten to ' + maxDays + (maxDays === 1 ? ' day' : ' days');
  $('fitLoan').onclick = () => {
    $('days').value = maxDays;
    $('days').focus();
    renderLoan();
  };
}

function renderSurvival() {
  $('survival').hidden = state.mode !== 'light';
  requestAnimationFrame(clearPlanner);
  if (state.mode !== 'light') return;
  const sides = [state.lux, ...(twoLights() ? [state.otherLux] : [])];
  // Same exposure in the brighter room, assuming dark storage between displays.
  const bright = Math.max(...sides), dim = Math.min(...sides);
  const hours = core.HOURS_PER_YEAR * dim / bright;
  $('loan').hidden = bright === dim;
  $('goLoan').hidden = bright === dim;
  if (bright !== dim) renderLoan();
  else delete $('loanLux').dataset.rooms;
  const display = hours >= 1 ? Math.round(hours) + ' hours' : (hours * 60).toFixed(1) + ' minutes';
  const budget = $('rotation');
  budget.replaceChildren();
  if (bright === dim) budget.textContent = 'Choose two different light levels to compare annual light budgets.';
  else {
    for (const [lux, time] of [[bright,display],[dim,'3,000 hours']]) {
      const rule = el('span', {});
      rule.className = 'exposure';
      rule.style.setProperty('--share', (100 * dim / lux) + '%');
      budget.append(el('strong', {textContent: time + ' at ' + lux.toLocaleString('en-US') + ' lux'}),rule);
    }
    budget.append('Equal annual dose of ' + (3000 * dim).toLocaleString('en-US') +
      ' lux-hours with the same filter and dark storage between displays. Paint can still fade. Equal dose does not guarantee equal damage.');
  }
  $('survivalIntro').textContent = state.years === 0 ? 'Five paints in the same pale tint, all new. Move the years slider to see which survive.' : `The same pale tint of five paints after ${plainYears()}, ultraviolet ${state.uv ? 'filtered out' : 'present'}. First box: new paint. Then: ${sides.map((lux) => `${lightName(lux).toLowerCase()} (${LIGHTS.find((l) => l.lux === lux).note})`).join(', ')}.`;
  $('swatches').replaceChildren(...['eosin', 'brazilwood', 'yellowlake', 'madder', 'steadyRed'].map((key) => {
    const p = PIGMENTS[key];
    const k = core.curve[p.colorant ?? 'madder']();
    const paper = new Array(36).fill(0.85);
    const at = (share) => core.spectrumToRgb(core.addGlaze(paper, k, 0.6 * share));
    const left = sides.map((lux) => core.remaining(core.doseMlxh(lux, state.years), p.sensitivity, !state.uv, lossFor(p.colorant ?? 'madder')));
    const boxes = left.map((range) => {
      const box = el('span', { className: 'chip' });
      box.style.background = css(at(range[state.case]));
      return box;
    });
    const fresh = el('span', { className: 'chip new', title: 'new paint' });
    fresh.style.background = css(at(1));
    return el('li', {},
      el('b', { textContent: p.name }),
      el('span', { className: 'strip' }, fresh, el('span', { className: 'arrow', textContent: '→' }), ...boxes),
      el('span', { textContent: `${state.years === 0 ? '' : sides.map((lux, i) => `${lightName(lux)}: ${leftText(left[i])}.`).join(' ')} ${p.note}` }));
  }));
}

// ---------- Controls ----------

const plainYears = () => (state.years === 0 ? 'no time' : state.years === 1 ? '1 year' : `${state.years} years`);

function update() {
  $('fadedText').textContent = state.faded === 0 ? 'full estimate' : state.faded === 1 ? 'museum photo' : `${Math.round((1 - state.faded) * 100)}% of simulated colour`;
  $('faded').setAttribute('aria-valuetext', $('fadedText').textContent);
  $('yearsText').textContent = state.years === 0 ? 'new paint' : plainYears();
  $('years').setAttribute('aria-valuetext', $('yearsText').textContent);
  $('years').value = state.years;
  $('leftTag').textContent = state.mode === 'history' ? 'Possible earlier colour' : lightName(state.lux);
  $('rightTag').textContent = twoLights() ? lightName(state.otherLux) : 'Museum photo, today';
  draw();
  renderResults();
}

const loadImage = (src) => new Promise((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error(`could not load ${src}`));
  image.src = src;
});

/** Shows a small copy of today's photo, at the right shape, until the full one is ready. */
function showPreview() {
  const view = views[painting().id][state.close ? 'close' : 'whole'];
  const frame = $('frame');
  frame.classList.add('waiting');
  frame.style.backgroundImage = `url("${view.small}")`;
  frame.style.aspectRatio = `${view.width} / ${view.height}`;
  frame.parentElement.style.setProperty('--ratio', view.width / view.height);
}

let request = 0;
async function showPainting() {
  const mine = ++request;
  showPreview();
  delete document.body.dataset.ready;
  const p = painting();
  const view = views[p.id];
  images = null;
  $('loading').hidden = false;
  $('loading').textContent = 'Loading the painting…';
  renderLabel();
  renderLayers();
  [...$('paintings').querySelectorAll('button')].forEach((b, i) => b.setAttribute('aria-current', i === state.painting ? 'true' : 'false'));
  $('closeUp').textContent = `Close-up: ${p.close.toLowerCase()}`;
  $('closeUp').setAttribute('aria-pressed', state.close);
  try {
    const whole = await Promise.all([loadImage(view.whole.image), loadImage(view.whole.mask)]);
    const shown = state.close ? await Promise.all([loadImage(view.close.image), loadImage(view.close.mask)]) : whole;
    if (mine !== request) return;
    images = { whole, shown };
  } catch {
    if (mine === request) $('loading').textContent = 'The painting did not load. Check the connection and reload the page.';
    return;
  }
  renderer.setImages(...images.shown);
  uploaded.fill(null);
  $('caption').textContent = `${p.artist}, ${p.title}${state.close ? ` (${p.close.toLowerCase()})` : ''}. ${p.museum}. `;
  $('loading').hidden = true;
  update();
  $('frame').classList.remove('waiting');
  document.body.dataset.ready = `${p.id}${state.close ? '-close' : ''}`;
}

function setMode(mode) {
  state.mode = mode;
  $('modeHistory').setAttribute('aria-pressed', mode === 'history');
  $('modeLight').setAttribute('aria-pressed', mode === 'light');
  $('historyControls').hidden = mode !== 'history';
  $('lightControls').hidden = mode !== 'light';
  renderLayers();
  update();
}

function wire() {
  $('paintings').append(...PAINTINGS.map((p, i) => {
    const button = el('button', {}, el('cite', { textContent: p.id === 'mignon' ? 'Flowers and a Watch' : p.title }), el('span', { textContent: p.artist.split(' ').pop() === 'Gogh' ? 'Van Gogh' : 'Mignon' }));
    button.onclick = () => {
      state.painting = i;
      scrollTo(0, 0);
      // The yellow rose is small in the whole painting, so start close.
      state.close = p.id === 'mignon';
      history.replaceState(null, '', `#${p.id}`);
      showPainting();
    };
    return el('li', {}, button);
  }));
  $('modeHistory').onclick = () => setMode('history');
  $('modeLight').onclick = () => setMode('light');
  $('modeLight').disabled = false;
  $('goLoan').onclick = () => {
    $('days').focus({ preventScroll: true });
    $('loan').scrollIntoView({ block: 'start' });
  };
  $('loanLux').oninput = $('priorDose').oninput = $('days').oninput = $('opening').oninput = renderLoan;
  $('faded').oninput = (e) => { state.faded = e.target.value / 100; update(); };
  $('modelMode').onchange = (e) => { state.model = e.target.value; update(); };
  $('split').oninput = (e) => { state.split = e.target.value / 100; draw(); };
  // Any touch of the page stops the opening sweep.
  for (const type of ['pointerdown', 'keydown', 'input']) document.addEventListener(type, () => { sweep.stopped = true; }, { capture: true });
  $('years').oninput = (e) => { state.years = Number(e.target.value); update(); };
  $('uv').checked = state.uv;
  $('uv').onchange = (e) => { state.uv = e.target.checked; update(); };
  $('case').onchange = (e) => { state.case = e.target.value; update(); };
  document.querySelectorAll('[data-years]').forEach((b) => (b.onclick = () => { state.years = Number(b.dataset.years); update(); }));
  for (const [id, key] of [['luxLeft', 'lux'], ['luxRight', 'otherLux']]) {
    $(id).append(...LIGHTS.map((l) => el('option', { value: l.lux, textContent: `${l.name}, ${l.note}`, selected: l.lux === state[key] })),
      ...(key === 'otherLux' ? [el('option', { value: 0, textContent: 'Museum photo, today' })] : []));
    $(id).onchange = (e) => { state[key] = Number(e.target.value); update(); };
  }
  $('closeUp').onclick = () => { state.close = !state.close; showPainting(); };

  const frame = $('frame');
  const drag = (e) => {
    const box = frame.getBoundingClientRect();
    state.split = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
    $('split').value = Math.round(state.split * 100);
    draw();
  };
  frame.addEventListener('pointerdown', (e) => { frame.setPointerCapture(e.pointerId); drag(e); });
  frame.addEventListener('pointermove', (e) => { if (frame.hasPointerCapture(e.pointerId)) drag(e); });

  $('sources').replaceChildren(...Object.keys(SOURCES).map((key) =>
    el('li', {}, link(key), SOURCES[key].title ? `. ${SOURCES[key].title}` : '', SOURCES[key].licence ? ` (${SOURCES[key].licence})` : '')));
}

// The first thing you see is the painting as it hangs today. Then the lost colour comes back once.
const sweep = { stopped: false };
function playSweep() {
  const target = 0.55, from = performance.now() + 1100, length = 2600;
  const step = (now) => {
    if (sweep.stopped) return;
    const t = Math.min(1, Math.max(0, (now - from) / length));
    state.split = target * (1 - (1 - t) ** 3);
    $('split').value = Math.round(state.split * 100);
    draw();
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

async function start() {
  const fetchOk = async (url) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    return r;
  };
  const wanted = PAINTINGS.findIndex((p) => `#${p.id}` === location.hash);
  if (wanted >= 0) {
    state.painting = wanted;
    state.close = PAINTINGS[wanted].id === 'mignon';
  }
  // The painting is the slowest part, so it starts loading along with the data.
  const early = fetchOk('data/views.json').then((r) => r.json()).then((data) => {
    views = data;
    showPreview();
    const { image, mask } = views[painting().id].whole;
    for (const src of [image, mask]) loadImage(src).catch(() => {}); // showPainting reports a failure
  });
  const [buffer, , eosin, validation] = await Promise.all([
    fetchOk('data/spectra.bin').then((r) => r.arrayBuffer()),
    early,
    fetchOk('data/eosin.json').then((r) => r.json()),
    fetchOk('data/validation.json').then((r) => r.json()),
  ]);
  spectra = Float32Array.from(new Uint16Array(buffer), (v) => v / 65535);
  core.setEosin(eosin.values);
  $('validationLine').textContent = validation.summary;
  wireSwatches(validation);
  addEventListener('scroll', clearPlanner, { passive: true });
  addEventListener('resize', clearPlanner);
  renderer = createRenderer($('canvas'), { forceCanvas: new URLSearchParams(location.search).has('canvas') });
  wire();
  const moving = !matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (moving) state.split = 0;
  await showPainting();
  if (moving) playSweep();
  window.beforeItFaded = { pixel: (x, y) => renderer.pixel(x, y), renderer: renderer.kind };
}

start().catch((error) => {
  $('loading').textContent = 'Something went wrong while loading. Please reload the page.';
  console.error(error);
});
