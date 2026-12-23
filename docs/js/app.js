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
  faded: 0, // 0 = as painted, 1 = today
  split: 0.5,
  lux: 200,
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
function fraction(layer, which = state.case, years = state.years) {
  if (state.mode === 'history') return 1 - state.faded;
  if (layer.kind === 'paint') return 1; // no sourced light rate: held as painted
  const pigment = PIGMENTS[settings(layer).pigment];
  const dose = core.doseMlxh(state.lux, years);
  return core.remaining(dose, pigment.sensitivity, !state.uv, lossFor(colorantOf(layer)))[which];
}

const strengths = () =>
  [0, 1].map((i) => {
    const layer = painting().layers[i];
    return settings(layer).on ? fraction(layer) : 0;
  });

const lutCache = new Map();
function lutFor(layer) {
  const amount = layer.amount * settings(layer).factor;
  const spec = { kind: layer.kind, colorant: colorantOf(layer) };
  const key = `${spec.colorant}:${amount.toFixed(3)}`;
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
  renderer.draw(strengths(), state.split);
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

const colourAt = (index, share) => {
  const layer = painting().layers[index];
  const t = typicalColour(index);
  return core.sampleLut(lutFor(layer), t.today, t.weight * share);
};
const css = (rgb) => `rgb(${rgb.map((v) => Math.round(v * 255)).join(' ')})`;
const chip = (rgb, caption) => {
  const box = el('span', { className: 'chip' });
  box.style.background = css(rgb);
  return el('figure', { className: 'swatch' }, box, el('figcaption', {}, el('span', { textContent: caption }), el('b', { textContent: core.colourName(rgb) })));
};
const percent = (v) => (v > 0 && v < 0.01 ? 'under 1%' : `${Math.round(v * 100)}%`);

// ---------- The report ----------

function renderLabel() {
  const p = painting();
  $('label').replaceChildren(
    el('p', { className: 'artist', textContent: p.artist }),
    el('h2', {}, el('cite', { textContent: p.title }), `, ${p.date}`),
    el('p', { className: 'lede', textContent: p.summary }),
    el('dl', { className: 'record' },
      ...[['Medium', p.medium], ['Museum', p.museum], ['Accession no.', p.accession], ['Credit', p.credit], ['Image', p.licence]]
        .flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: v })]),
      el('dt', { textContent: 'Record' }), el('dd', {}, el('a', { href: p.link, textContent: 'Museum page' })),
      el('dt', { textContent: 'Research' }), el('dd', {}, link(p.source))),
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
    $(`pair${i}`).replaceChildren(chip(today, 'Today'), chip(start, 'Estimate'), chip(now, 'On screen'));
    let note = '';
    if (state.mode === 'light') {
      if (layer.kind === 'paint') {
        note = 'Held at the estimated starting colour. No light-based rate is available for this chemical change.';
      } else {
        note = `Colorant left after ${state.years} years: ${percent(fraction(layer, 'mid'))} (range ${percent(fraction(layer, 'low'))} to ${percent(fraction(layer, 'high'))}). Light sensitivity: ${core.SENSITIVITY[PIGMENTS[s.pigment].sensitivity].label}.`;
      }
    }
    $(`left${i}`).textContent = note;
    spoken.push(`${layer.area}: ${core.colourName(now)}${state.mode === 'history' ? `, today ${core.colourName(today)}` : ''}`);
  });
  const lead = state.mode === 'history'
    ? `Reconstruction with ${Math.round(state.faded * 100)} percent of the lost change applied.`
    : `After ${state.years} years at ${state.lux} lux.`;
  const message = `${lead} ${spoken.join('. ')}.`;
  clearTimeout(renderResults.timer);
  renderResults.timer = setTimeout(() => ($('status').textContent = message), 250);
  $('canvas').setAttribute('aria-label', `${painting().title} by ${painting().artist}. Left of the line: ${message} Right of the line: the museum photo.`);
  renderSurvival();
}

function renderSurvival() {
  $('survival').hidden = state.mode !== 'light';
  if (state.mode !== 'light') return;
  const light = LIGHTS.find((l) => l.lux === state.lux);
  $('survivalIntro').textContent = `The same pale tint of each paint after ${state.years} years, ${light.name.toLowerCase()} (${light.note}), ultraviolet ${state.uv ? 'filtered out' : 'present'}. The three boxes are worst, middle and best case.`;
  $('swatches').replaceChildren(...['eosin', 'brazilwood', 'yellowlake', 'madder', 'steadyRed'].map((key) => {
    const p = PIGMENTS[key];
    const k = core.curve[p.colorant ?? 'madder']();
    const paper = new Array(36).fill(0.85);
    const at = (share) => core.spectrumToRgb(core.addGlaze(paper, k, 0.6 * share));
    const left = core.remaining(core.doseMlxh(state.lux, state.years), p.sensitivity, !state.uv, lossFor(p.colorant ?? 'madder'));
    const boxes = ['low', 'mid', 'high'].map((c) => {
      const box = el('span', { className: 'chip', title: `${c === 'mid' ? 'middle' : c === 'low' ? 'worst' : 'best'} case: ${percent(left[c])} left` });
      box.style.background = css(at(left[c]));
      return box;
    });
    const fresh = el('span', { className: 'chip new', title: 'new paint' });
    fresh.style.background = css(at(1));
    return el('li', {},
      el('b', { textContent: p.name }),
      el('span', { className: 'strip' }, fresh, el('span', { className: 'arrow', textContent: '→' }), ...boxes),
      el('span', { textContent: `${percent(left.mid)} of the colorant left (${percent(left.low)} to ${percent(left.high)}); looks ${core.colourName(at(left.mid))}. ${p.note}` }));
  }));
}

// ---------- Controls ----------

function update() {
  $('fadedText').textContent = state.faded === 0 ? 'model start' : state.faded === 1 ? 'museum photo' : `${Math.round(state.faded * 100)}% toward today`;
  $('faded').setAttribute('aria-valuetext', $('fadedText').textContent);
  $('yearsText').textContent = `${state.years} years`;
  $('years').setAttribute('aria-valuetext', `${state.years} years`);
  $('years').value = state.years;
  $('leftTag').textContent = state.mode === 'history' ? 'Reconstruction' : `Model: after ${state.years} years`;
  draw();
  renderResults();
}

const loadImage = (src) => new Promise((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error(`could not load ${src}`));
  image.src = src;
});

let request = 0;
async function showPainting() {
  const mine = ++request;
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
  $('frame').style.aspectRatio = `${images.shown[0].naturalWidth} / ${images.shown[0].naturalHeight}`;
  $('frame').parentElement.style.setProperty('--ratio', images.shown[0].naturalWidth / images.shown[0].naturalHeight);
  $('caption').textContent = `${p.artist}, ${p.title}${state.close ? ` (${p.close.toLowerCase()})` : ''}. ${p.museum}. `;
  $('loading').hidden = true;
  update();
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
      $('report').scrollTop = 0;
      // The yellow rose is small in the whole painting, so start close.
      state.close = p.id === 'mignon';
      history.replaceState(null, '', `#${p.id}`);
      showPainting();
    };
    return el('li', {}, button);
  }));
  $('modeHistory').onclick = () => setMode('history');
  $('modeLight').onclick = () => setMode('light');
  $('faded').oninput = (e) => { state.faded = e.target.value / 100; update(); };
  $('split').oninput = (e) => { state.split = e.target.value / 100; draw(); };
  $('years').oninput = (e) => { state.years = Number(e.target.value); update(); };
  $('uv').checked = state.uv;
  $('uv').onchange = (e) => { state.uv = e.target.checked; update(); };
  $('case').onchange = (e) => { state.case = e.target.value; update(); };
  document.querySelectorAll('[data-years]').forEach((b) => (b.onclick = () => { state.years = Number(b.dataset.years); update(); }));
  $('lights').append(...LIGHTS.map((l) => {
    const input = el('input', { type: 'radio', name: 'lux', value: l.lux, checked: l.lux === state.lux });
    input.onchange = () => { state.lux = l.lux; update(); };
    return el('label', {}, input, el('span', {}, el('b', { textContent: l.name }), el('small', { textContent: l.note })));
  }));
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

async function start() {
  const fetchOk = async (url) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    return r;
  };
  const [buffer, viewData, eosin, validation] = await Promise.all([
    fetchOk('data/spectra.bin').then((r) => r.arrayBuffer()),
    fetchOk('data/views.json').then((r) => r.json()),
    fetchOk('data/eosin.json').then((r) => r.json()),
    fetchOk('data/validation.json').then((r) => r.json()),
  ]);
  spectra = Float32Array.from(new Uint16Array(buffer), (v) => v / 65535);
  views = viewData;
  core.setEosin(eosin.values);
  $('validationLine').textContent = validation.summary;
  renderer = createRenderer($('canvas'), { forceCanvas: new URLSearchParams(location.search).has('canvas') });
  wire();
  const wanted = PAINTINGS.findIndex((p) => `#${p.id}` === location.hash);
  if (wanted >= 0) {
    state.painting = wanted;
    state.close = PAINTINGS[wanted].id === 'mignon';
  }
  await showPainting();
  window.beforeItFaded = { pixel: (x, y) => renderer.pixel(x, y), renderer: renderer.kind };
}

start().catch((error) => {
  $('loading').textContent = 'Something went wrong while loading. Please reload the page.';
  console.error(error);
});
