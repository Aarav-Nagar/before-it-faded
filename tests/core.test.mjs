import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import * as core from '../docs/js/core.js';
import { PAINTINGS } from '../docs/js/content.js';

const ROOT = new URL('..', import.meta.url);
const eosinData = JSON.parse(readFileSync(new URL('docs/data/eosin.json', ROOT), 'utf8'));
core.setEosin(eosinData.values);

const specBuf = readFileSync(new URL('docs/data/spectra.bin', ROOT));
const spectra = Float32Array.from(
  new Uint16Array(specBuf.buffer, specBuf.byteOffset, specBuf.byteLength / 2),
  (v) => v / 65535,
);

test('smoothSpectrum D65 roundtrip preserves linear sRGB and stays smooth in [0, 1]', () => {
  const cases = [
    [0.5, 0.5, 0.5],
    [0.85, 0.85, 0.85],
    [0.7, 0.12, 0.15],
    [0.1, 0.45, 0.2],
    [0.08, 0.18, 0.6],
    [0.8, 0.65, 0.1],
  ];
  for (const lin of cases) {
    const R = core.smoothSpectrum(lin);
    assert.equal(R.length, 36);
    for (const v of R) {
      assert.ok(v > 0 && v < 1, `reflectance out of (0,1): ${v}`);
    }
    const rgbOut = core.spectrumToRgb(R);
    for (let c = 0; c < 3; c++) {
      assert.ok(Math.abs(rgbOut[c] - core.toGamma(lin[c])) < 1e-4, `channel ${c} roundtrip mismatch`);
    }
    const labIn = core.rgbToLab(lin.map(core.toGamma));
    const labOut = core.xyzToLab(core.spectrumToXyz(R));
    assert.ok(core.deltaE(labIn, labOut) < 0.05, 'Lab roundtrip dE too large');
  }
});

test('Kubelka-Munk ks and reflectance are exact inverses and monotonic', () => {
  let prevKs = Infinity;
  for (const R of [0.02, 0.08, 0.2, 0.45, 0.7, 0.88, 0.99, 1.0]) {
    const k = core.ks(R);
    const back = core.reflectance(k);
    assert.ok(Math.abs(back - R) < 1e-12, `inverse mismatch at R=${R}`);
    assert.ok(k < prevKs, 'ks must decrease as reflectance increases');
    prevKs = k;
  }
  assert.equal(core.ks(1), 0);
  assert.equal(core.reflectance(0), 1);
});

test('addGlaze and mixPaint are monotonic and identity at zero', () => {
  const base = core.smoothSpectrum([0.75, 0.72, 0.7]);
  const madder = core.curve.madder();
  const eosin = core.curve.eosin();
  assert.ok(Math.max(...eosin) === 1);

  const zeroGlaze = core.addGlaze(base, madder, 0);
  for (let i = 0; i < 36; i++) assert.ok(Math.abs(zeroGlaze[i] - base[i]) < 1e-12);

  const g1 = core.addGlaze(base, madder, 0.4);
  const g2 = core.addGlaze(base, madder, 1.2);
  // At peak absorption (520 nm = index 14), reflectance drops monotonically with amount
  assert.ok(g2[14] < g1[14] && g1[14] < base[14]);
  for (let i = 0; i < 36; i++) {
    assert.ok(g2[i] <= g1[i] + 1e-12 && g1[i] <= base[i] + 1e-12);
  }

  const orpiment = core.curve.orpimentPaint();
  const m0 = core.mixPaint(base, orpiment, 0);
  const mHalf = core.mixPaint(base, orpiment, 0.5);
  const mFull = core.mixPaint(base, orpiment, 1);
  for (let i = 0; i < 36; i++) {
    assert.ok(Math.abs(m0[i] - base[i]) < 1e-12);
    assert.ok(Math.abs(mFull[i] - orpiment[i]) < 1e-12);
    const lo = Math.min(base[i], orpiment[i]) - 1e-12;
    const hi = Math.max(base[i], orpiment[i]) + 1e-12;
    assert.ok(mHalf[i] >= lo && mHalf[i] <= hi);
  }
});

test('doseMlxh, noticeableLoss, and remaining follow CCI Blue Wool bands', () => {
  assert.equal(core.doseMlxh(200, 50), 30);
  assert.equal(core.doseMlxh(50, 0), 0);

  const loss = core.noticeableLoss(core.curve.eosin());
  assert.ok(loss > 0 && loss < 1);

  const zero = core.remaining(0, 'high', true, loss);
  assert.deepEqual(zero, { low: 1, mid: 1, high: 1 });

  const highUv = core.remaining(30, 'high', true, loss);
  const highNoUv = core.remaining(30, 'high', false, loss);
  const medNoUv = core.remaining(30, 'medium', false, loss);
  const lowNoUv = core.remaining(30, 'low', false, loss);

  for (const r of [highUv, highNoUv, medNoUv, lowNoUv]) {
    assert.ok(r.low > 0 && r.low < r.mid && r.mid < r.high && r.high <= 1);
  }
  assert.ok(highUv.mid < highNoUv.mid, 'UV must accelerate fading');
  assert.ok(highNoUv.mid < medNoUv.mid && medNoUv.mid < lowNoUv.mid, 'Blue Wool sensitivity ordering');
});

test('buildLut and sampleLut match direct spectral glazing and respect strength=0', () => {
  const layer = { kind: 'glaze', colorant: 'eosin' };
  const amount = 0.9;
  const lut = core.buildLut(spectra, layer, amount);
  assert.equal(lut.length, core.GRID ** 3 * core.LEVELS * 4);

  const rgb = [0.42, 0.54, 0.72];
  const atZero = core.sampleLut(lut, rgb, 0);
  for (let c = 0; c < 3; c++) assert.ok(Math.abs(atZero[c] - rgb[c]) < 1e-6);

  const atFull = core.sampleLut(lut, rgb, 1);
  const direct = core.spectrumToRgb(
    core.addGlaze(core.smoothSpectrum(rgb.map(core.toLinear)), core.curve.eosin(), amount),
  );
  const de = core.deltaE(core.rgbToLab(atFull), core.rgbToLab(direct));
  assert.ok(de < 1.5, `LUT vs direct spectral glaze dE too large: ${de}`);
});

test('colourName returns accurate plain-language colour labels', () => {
  assert.equal(core.colourName([0.96, 0.96, 0.95]), 'white');
  assert.equal(core.colourName([0.08, 0.08, 0.08]), 'near black');
  assert.equal(core.colourName([0.5, 0.5, 0.5]), 'grey');
  assert.match(core.colourName([0.92, 0.72, 0.78]), /pink/);
  assert.match(core.colourName([0.15, 0.42, 0.72]), /blue/);
  assert.match(core.colourName([0.55, 0.3, 0.75]), /purple/);
  assert.match(core.colourName([0.9, 0.82, 0.25]), /yellow/);
});

test('data assets and validation output are complete and consistent', () => {
  assert.equal(eosinData.values.length, 36);
  assert.equal(specBuf.byteLength, core.GRID ** 3 * 36 * 2);

  const views = JSON.parse(readFileSync(new URL('docs/data/views.json', ROOT), 'utf8'));
  assert.equal(PAINTINGS.length, 3);
  for (const p of PAINTINGS) {
    assert.ok(views[p.id], `missing views entry for ${p.id}`);
    for (const mode of ['whole', 'close']) {
      const entry = views[p.id][mode];
      assert.ok(entry.width > 500 && entry.height > 500);
      assert.ok(existsSync(new URL(`docs/${entry.image}`, ROOT)), `missing ${entry.image}`);
      assert.ok(existsSync(new URL(`docs/${entry.mask}`, ROOT)), `missing ${entry.mask}`);
    }
  }

  const val = JSON.parse(readFileSync(new URL('docs/data/validation.json', ROOT), 'utf8'));
  assert.equal(val.dataset.swatches, 11);
  assert.equal(val.directTruVueVsUncovered.n, 11);
  assert.equal(val.recoveredCoveredVsUncovered.n, 11);
  assert.equal(val.loocvTruVueVsUncovered.n, 11);
  assert.ok(val.loocvTruVueVsUncovered.summary.kmMatrix.mean < val.loocvTruVueVsUncovered.summary.noChange.mean);
  assert.equal(val.irisesDirectionalCheck.petals.fractionInExpectedDirection, 1);
  assert.equal(val.irisesDirectionalCheck.wall.fractionInExpectedDirection, 1);
  assert.ok(typeof val.summary === 'string' && val.summary.length > 80);

  const kmLut = core.buildLut(spectra, { kind: 'glaze', colorant: 'eosin' }, 0.9);
  const blendLut = core.buildLut(spectra, { kind: 'blend', baseKind: 'glaze', colorant: 'eosin' }, 0.9);
  const sample = [0.22, 0.35, 0.68];
  assert.deepEqual(core.sampleLut(blendLut, sample, 0), sample);
  assert.ok(core.deltaE(core.rgbToLab(core.sampleLut(kmLut, sample, 1)), core.rgbToLab(core.sampleLut(blendLut, sample, 1))) > 3);
});

test('one more lux crosses the boundary without changing hours or rooms', () => {
  for (const [prior, edge] of [[0, 625], [80000, 291], [149760, 1]]) {
    const at = core.compareLoan(50, 5000, edge, 30, 8, prior);
    const over = core.compareLoan(50, 5000, edge + 1, 30, 8, prior);
    assert.equal(at.threshold, edge);
    assert.ok(at.requested <= at.budget && over.requested > at.budget);
    assert.equal(at.viewingHours, 240);
    assert.equal(at.gainedHours, 240 - at.roomHours);
    assert.equal(over.roomHours, at.roomHours);
  }
  assert.equal(core.compareLoan(50, 5000, 625, 30, 8).gainedHours, 216);
  assert.equal(core.compareLoan(50, 5000, 626, 30, 8).requested - 150000, 240);
  assert.equal(core.compareLoan(50, 5000, 1, 30, 8, 149761).threshold, null);
  assert.equal(core.compareLoan(50, 5000, 5000, 3, 8).threshold, null);
});

test('a loan fits the dim room budget for whole days only', () => {
  assert.deepEqual(core.loanPlan(50, 5000, 30, 8), { budget: 150000, requested: 1200000, maxDays: 3, maxLux: 625 });
  for (const bright of [200, 500, 5000]) for (const hours of [1, 8, 24]) {
    const { maxDays, budget } = core.loanPlan(50, bright, 365, hours);
    assert.ok(maxDays >= 1);
    assert.ok(core.loanPlan(50, bright, maxDays, hours).requested <= budget);
    assert.ok(core.loanPlan(50, bright, maxDays + 1, hours).requested > budget);
  }
});

test('prior loans reduce the available dose and can rule out every full day', () => {
  assert.deepEqual(core.loanPlan(50, 5000, 30, 8, 80000),
    { budget: 70000, requested: 1200000, maxDays: 1, maxLux: 291 });
  for (const prior of [150000, 150001]) {
    assert.deepEqual(core.loanPlan(50, 5000, 1, 8, prior),
      { budget: 0, requested: 40000, maxDays: 0, maxLux: 0 });
  }
  assert.equal(core.loanPlan(50, 5000, 1, 8, 110001).maxDays, 0);
  assert.equal(core.loanPlan(50, 5000, 1, 8, 110000).maxDays, 1);
});
