// Colour-path comparison against Zenodo record 18957350 ("Fading of Madder Lake Pigment")
// and directional check on Van Gogh's Irises.
// Reads tests/fixtures/ CSVs + docs/data/{eosin.json,spectra.bin}, writes docs/data/validation.json.
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import * as core from '../docs/js/core.js';

const ROOT = new URL('..', import.meta.url);
const readText = (rel) => readFileSync(new URL(rel, ROOT), 'utf8');

core.setEosin(JSON.parse(readText('docs/data/eosin.json')).values);
const specBuf = readFileSync(new URL('docs/data/spectra.bin', ROOT));
const spectra = Float32Array.from(
  new Uint16Array(specBuf.buffer, specBuf.byteOffset, specBuf.byteLength / 2),
  (v) => v / 65535,
);

const rows1 = readText('tests/fixtures/Colorimetry madder lake CIElab76.csv')
  .trim()
  .split(/\r?\n/)
  .slice(1)
  .map((l) => l.split(';'));
const rows2 = readText('tests/fixtures/DeltaE madder lake covered uncovered TruVue.csv')
  .trim()
  .split(/\r?\n/)
  .slice(1)
  .map((l) => l.split(';'));

// In Colorimetry madder lake CIElab76.csv, the Covered a* and b* columns contain duplicated
// Covered L* values, and the three E-value columns are permuted by sample across rows.
// We verify the E-value permutation bijectively using Uncovered and TruVue (max error < 0.01),
// then recover each row's Covered (a*, b*) from Covered L*, DeltaE(C,U), DeltaE(C,T), and E_C.
const perm = rows1.map((row) => {
  const [lu, au, bu] = row.slice(2, 5).map(Number);
  const [lt, at, bt] = row.slice(6, 9).map(Number);
  const cu = Math.hypot(lu, au, bu);
  const ct = Math.hypot(lt, at, bt);
  let best = 0;
  let bestErr = Infinity;
  for (let j = 0; j < rows1.length; j++) {
    const err = Math.abs(Number(rows1[j][5]) - cu) + Math.abs(Number(rows1[j][9]) - ct);
    if (err < bestErr) {
      bestErr = err;
      best = j;
    }
  }
  return { j: best, err: bestErr };
});

function recoverCoveredRow(i) {
  const [lu, au, bu] = rows1[i].slice(2, 5).map(Number);
  const [lt, at, bt] = rows1[i].slice(6, 9).map(Number);
  const lc = Number(rows1[i][10]);
  const ec = Number(rows1[perm[i].j][13]);
  const dcu = Number(rows2[i][2]);
  const dct = Number(rows2[i][3]);
  const loss = (x, y) =>
    (Math.hypot(lc - lu, x - au, y - bu) - dcu) ** 2 +
    (Math.hypot(lc - lt, x - at, y - bt) - dct) ** 2 +
    (Math.hypot(lc, x, y) - ec) ** 2;
  let best = [at, bt, loss(at, bt)];
  for (const [sa, sb] of [[at, bt], [au, bu], [at + 3, bt + 3]]) {
    let x = sa;
    let y = sb;
    let step = 1.0;
    while (step > 1e-6) {
      let improved = false;
      for (const [dx, dy] of [
        [step, 0], [-step, 0], [0, step], [0, -step],
        [step, step], [-step, -step], [step, -step], [-step, step],
      ]) {
        const v = loss(x + dx, y + dy);
        if (v < loss(x, y)) {
          x += dx;
          y += dy;
          improved = true;
        }
      }
      if (!improved) step *= 0.5;
    }
    const v = loss(x, y);
    if (v < best[2]) best = [x, y, v];
  }
  return {
    lab: [lc, best[0], best[1]],
    dcuErr: Math.abs(Math.hypot(lc - lu, best[0] - au, best[1] - bu) - dcu),
    dctErr: Math.abs(Math.hypot(lc - lt, best[0] - at, best[1] - bt) - dct),
    ecErr: Math.abs(Math.hypot(lc, best[0], best[1]) - ec),
  };
}

const recoveredRows = rows1.map((_, i) => recoverCoveredRow(i));

const bySwatch = new Map();
for (let i = 0; i < rows1.length; i++) {
  const s = Number(rows1[i][1]);
  if (!bySwatch.has(s)) bySwatch.set(s, { swatch: s, mixture: rows1[i][0], U: [], T: [], C: [] });
  bySwatch.get(s).U.push(rows1[i].slice(2, 5).map(Number));
  bySwatch.get(s).T.push(rows1[i].slice(6, 9).map(Number));
  bySwatch.get(s).C.push(recoveredRows[i].lab);
}

const meanLab = (arr) => [0, 1, 2].map((c) => arr.reduce((a, x) => a + x[c], 0) / arr.length);
const labToR = (lab) => core.smoothSpectrum(core.xyzToLinearRgb(core.labToXyz(lab)));
const rToLab = (R) => core.xyzToLab(core.spectrumToXyz(R));
const labToRgb = (lab) =>
  core.xyzToLinearRgb(core.labToXyz(lab)).map((v) => core.toGamma(Math.min(1, Math.max(0, v))));

const madder = core.curve.madder();
const groundKs = core.ks(0.88);

function min1D(fn, lo, hi) {
  let bestX = lo;
  let bestY = fn(lo);
  const steps = 120;
  for (let i = 1; i <= steps; i++) {
    const x = lo + (hi - lo) * (i / steps);
    const y = fn(x);
    if (y < bestY) {
      bestY = y;
      bestX = x;
    }
  }
  let a = Math.max(lo, bestX - (hi - lo) / steps);
  let b = Math.min(hi, bestX + (hi - lo) / steps);
  const phi = (Math.sqrt(5) - 1) / 2;
  for (let it = 0; it < 40; it++) {
    const x1 = b - phi * (b - a);
    const x2 = a + phi * (b - a);
    if (fn(x1) < fn(x2)) b = x2;
    else a = x1;
  }
  const x = (a + b) / 2;
  return [x, fn(x)];
}

const summarize = (arr) => {
  const s = [...arr].sort((a, b) => a - b);
  const mean = arr.reduce((a, b) => a + b, 0) / arr.length;
  const median = s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
  return {
    mean: Number(mean.toFixed(2)),
    median: Number(median.toFixed(2)),
    max: Number(s[s.length - 1].toFixed(2)),
  };
};

function evaluateCondition(pairs) {
  const errs = {
    noChange: [],
    rgbFade: [],
    test1Fade: [],
    test1MadderRemove: [],
    test2Restore: [],
    rgbRestore: [],
  };
  const perSwatch = [];
  for (const { swatch, mixture, startLab, targetLab } of pairs) {
    const rStart = labToR(startLab);
    const rTarget = labToR(targetLab);
    const ksStart = rStart.map(core.ks);
    const rgbStart = labToRgb(startLab);
    const rgbTarget = labToRgb(targetLab);

    const dNo = core.deltaE(startLab, targetLab);
    const [tRgbF, dRgbF] = min1D(
      (t) => core.deltaE(core.rgbToLab(rgbStart.map((c) => c * (1 - t) + t)), targetLab),
      0,
      1,
    );
    const [fKm, dTest1] = min1D(
      (f) => core.deltaE(rToLab(ksStart.map((x) => core.reflectance(groundKs + f * (x - groundKs)))), targetLab),
      0,
      1,
    );
    const [dMad, dTest1Mad] = min1D(
      (d) => core.deltaE(rToLab(ksStart.map((x, i) => core.reflectance(Math.max(groundKs, x - d * madder[i])))), targetLab),
      0,
      10,
    );
    const [amt, dTest2] = min1D(
      (a) => core.deltaE(rToLab(core.addGlaze(rTarget, madder, a)), startLab),
      0,
      5,
    );
    const [tRgbR, dRgbR] = min1D(
      (t) => core.deltaE(core.rgbToLab(rgbTarget.map((c) => Math.min(1, Math.max(0, (c - t) / (1 - t))))), startLab),
      0,
      0.85,
    );

    errs.noChange.push(dNo);
    errs.rgbFade.push(dRgbF);
    errs.test1Fade.push(dTest1);
    errs.test1MadderRemove.push(dTest1Mad);
    errs.test2Restore.push(dTest2);
    errs.rgbRestore.push(dRgbR);

    perSwatch.push({
      swatch,
      mixture,
      startLab: startLab.map((v) => Number(v.toFixed(2))),
      targetLab: targetLab.map((v) => Number(v.toFixed(2))),
      noChange: Number(dNo.toFixed(2)),
      rgbFade: Number(dRgbF.toFixed(2)),
      rgbFadeFrac: Number(tRgbF.toFixed(3)),
      test1Fade: Number(dTest1.toFixed(2)),
      test1LeftFrac: Number(fKm.toFixed(3)),
      test1MadderRemove: Number(dTest1Mad.toFixed(2)),
      test1MadderAmt: Number(dMad.toFixed(3)),
      test2Restore: Number(dTest2.toFixed(2)),
      test2Amt: Number(amt.toFixed(3)),
      rgbRestore: Number(dRgbR.toFixed(2)),
      rgbRestoreFrac: Number(tRgbR.toFixed(3)),
    });
  }
  return {
    n: pairs.length,
    summary: Object.fromEntries(Object.entries(errs).map(([k, v]) => [k, summarize(v)])),
    swatches: perSwatch,
  };
}

const swatches = [...bySwatch.values()];
const recoveredCoveredVsTruVue = evaluateCondition(
  swatches.map((s) => ({ ...s, startLab: meanLab(s.C), targetLab: meanLab(s.T) })),
);
const recoveredCoveredVsUncovered = evaluateCondition(
  swatches.map((s) => ({ ...s, startLab: meanLab(s.C), targetLab: meanLab(s.U) })),
);
const directTruVueVsUncovered = evaluateCondition(
  swatches.map((s) => ({ ...s, startLab: meanLab(s.T), targetLab: meanLab(s.U) })),
);

// Test the *actual* two display transforms rather than using a fading
// model as a proxy for restoration. Only the observed U and T areas enter.
// The two transforms each get one shared slider value, chosen on ten other
// swatches. This secondary analysis uses the same data as the earlier fits.
function displayCheck(samples) {
  const candidates = Array.from({ length: 101 }, (_, i) => i / 100);
  const display = ['glaze', 'blend'].map(kind => core.buildLut(spectra,
    { kind, baseKind: 'glaze', colorant: 'madder' }, 1));
  const cases = samples.map(s => {
    const rgb = labToRgb(meanLab(s.U));
    const target = meanLab(s.T);
    const error = c => core.deltaE(core.rgbToLab(c), target);
    return {
      id: s.swatch, rgb, target, unchanged: error(rgb),
      trials: display.map(lut => candidates.map(x => error(core.sampleLut(lut, rgb, x)))),
    };
  });
  const round = v => Number(v.toFixed(4));
  const rows = cases.map((s, hold) => {
    const train = cases.filter((_, j) => j !== hold);
    const choose = k => {
      const loss = candidates.map((_, i) => train.reduce((sum, t) => sum + t.trials[k][i], 0));
      const idx = loss.indexOf(Math.min(...loss));
      return { strength: candidates[idx], error: round(s.trials[k][idx]),
        rgb: core.sampleLut(display[k], s.rgb, candidates[idx]).map(round) };
    };
    return { id: s.id, input: s.rgb, target: labToRgb(s.target), targetLab: s.target,
      unchanged: round(s.unchanged), glaze: choose(0), blend: choose(1) };
  });
  return {
    note: 'Exploratory leave-one-swatch-out reconstruction from raw Uncovered to UV-filtered measurements. Madder amount 1, strength 0 to 100% in 1% steps, minimum mean CIE76 on the other ten. Targets are measured Lab. RGB chips are screen approximations.',
    unchanged: summarize(rows.map(r => r.unchanged)),
    glaze: summarize(rows.map(r => r.glaze.error)),
    blend: summarize(rows.map(r => r.blend.error)), rows
  };
}
const displayValidation = displayCheck(swatches);

function loocvCondition(pairs) {
  const pre = pairs.map((p) => ({
    ...p,
    ksStart: labToR(p.startLab).map(core.ks),
    rgbStart: labToRgb(p.startLab),
  }));
  const errs = { noChange: [], rgbFade: [], kmWhite88: [], kmMatrix: [] };
  const g88 = core.ks(0.88);
  const gGrid = [];
  for (let g = 0.08; g <= 0.48; g += 0.04) gGrid.push({ g, kg: core.ks(g) });

  for (let hold = 0; hold < pre.length; hold++) {
    const train = pre.filter((_, i) => i !== hold);
    const test = pre[hold];
    errs.noChange.push(core.deltaE(test.startLab, test.targetLab));

    let bestT = 0;
    let bestRgbErr = Infinity;
    for (let t = 0; t <= 0.14; t += 0.004) {
      const err = train.reduce((a, p) => a + core.deltaE(core.rgbToLab(p.rgbStart.map((c) => c * (1 - t) + t)), p.targetLab), 0);
      if (err < bestRgbErr) { bestRgbErr = err; bestT = t; }
    }
    errs.rgbFade.push(core.deltaE(core.rgbToLab(test.rgbStart.map((c) => c * (1 - bestT) + bestT)), test.targetLab));

    let bestF88 = 1;
    let bestE88 = Infinity;
    for (let f = 0.80; f <= 1.0; f += 0.01) {
      const err = train.reduce((a, p) => a + core.deltaE(rToLab(p.ksStart.map((x) => core.reflectance(g88 + f * (x - g88)))), p.targetLab), 0);
      if (err < bestE88) { bestE88 = err; bestF88 = f; }
    }
    errs.kmWhite88.push(core.deltaE(rToLab(test.ksStart.map((x) => core.reflectance(g88 + bestF88 * (x - g88)))), test.targetLab));

    let bestKg = gGrid[0].kg;
    let bestF = 1;
    let bestEKm = Infinity;
    for (const { kg } of gGrid) {
      for (let f = 0.72; f <= 1.0; f += 0.015) {
        const err = train.reduce((a, p) => a + core.deltaE(rToLab(p.ksStart.map((x) => core.reflectance(kg + f * (x - kg)))), p.targetLab), 0);
        if (err < bestEKm) { bestEKm = err; bestKg = kg; bestF = f; }
      }
    }
    errs.kmMatrix.push(core.deltaE(rToLab(test.ksStart.map((x) => core.reflectance(bestKg + bestF * (x - bestKg)))), test.targetLab));
  }
  return {
    n: pairs.length,
    note: 'Fit global parameters on the ten other swatches. Covered coordinates depend on Uncovered readings, so that comparison is exploratory.',
    summary: Object.fromEntries(Object.entries(errs).map(([k, v]) => [k, summarize(v)])),
  };
}

const loocvTruVueVsUncovered = loocvCondition(
  swatches.map((s) => ({ ...s, startLab: meanLab(s.T), targetLab: meanLab(s.U) })),
);
const loocvCoveredVsUncovered = loocvCondition(
  swatches.map((s) => ({ ...s, startLab: meanLab(s.C), targetLab: meanLab(s.U) })),
);

// Directional check on Van Gogh's Irises (petals -> purple, wall -> pink)
const irisesData = JSON.parse(
  execFileSync(
    'python',
    [
      '-c',
      `import json, numpy as np
from PIL import Image
p = Image.open('docs/img/irises.jpg')
w = 300; h = round(w * p.height / p.width)
pa = np.asarray(p.resize((w, h)), dtype=np.uint8).reshape(-1, 3).tolist()
ma = np.asarray(Image.open('docs/img/irises-mask.webp').resize((w, h)), dtype=np.uint8).reshape(-1, 3).tolist()
print(json.dumps([pa, ma]))`,
    ],
    { cwd: ROOT, maxBuffer: 50 * 1024 * 1024 },
  ).toString(),
);

const [irisesPx, irisesMask] = irisesData;
const lutPetals = core.buildLut(spectra, { kind: 'glaze', colorant: 'eosin' }, 7);
const lutWall = core.buildLut(spectra, { kind: 'glaze', colorant: 'eosin' }, 0.14);

function checkIrisesDirection(channel, lut, checkFn) {
  let count = 0;
  let shifted = 0;
  let sumDa = 0;
  let sumDb = 0;
  let sumDe = 0;
  for (let i = 0; i < irisesPx.length; i++) {
    const m = irisesMask[i][channel];
    if (m <= 25) continue;
    const rgb = irisesPx[i].map((v) => v / 255);
    const out = core.sampleLut(lut, rgb, m / 255);
    const labIn = core.rgbToLab(rgb);
    const labOut = core.rgbToLab(out);
    count += 1;
    const da = labOut[1] - labIn[1];
    const db = labOut[2] - labIn[2];
    sumDa += da;
    sumDb += db;
    sumDe += core.deltaE(labIn, labOut);
    if (checkFn(labIn, labOut, out)) shifted += 1;
  }
  return {
    pixels: count,
    fractionInExpectedDirection: Number((shifted / count).toFixed(4)),
    meanDeltaA: Number((sumDa / count).toFixed(2)),
    meanDeltaB: Number((sumDb / count).toFixed(2)),
    meanDeltaE: Number((sumDe / count).toFixed(2)),
  };
}

const irisesCheck = {
  // Petals: blue -> purple means a* increases (redder) and hue moves toward purple (285..325 deg)
  petals: checkIrisesDirection(0, lutPetals, (a, b) => b[1] > a[1]),
  // Wall: near white -> pink means a* increases (redder) and L* decreases slightly
  wall: checkIrisesDirection(1, lutWall, (a, b) => b[1] > a[1] && b[0] < a[0]),
};

const result = {
  dataset: {
    record: '10.5281/zenodo.18957350',
    title: 'Fading of Madder Lake Pigment',
    swatches: 11,
    readingsPerCondition: 5,
    dataAnomaly:
      'In Colorimetry madder lake CIElab76.csv, Covered a* and b* columns are overwritten with Covered L*, and E-value columns are permuted across samples. Covered a* and b* were algebraically recovered from Covered L*, DeltaE(C,U), DeltaE(C,T), and permutation-aligned E_C; TruVue vs Uncovered uses raw CSV readings directly.',
    permutationBijectionMaxErr: Number(Math.max(...perm.map((p) => p.err)).toFixed(4)),
    coveredRecoveryMaxResiduals: {
      deltaECoveredUncovered: Number(Math.max(...recoveredRows.map((r) => r.dcuErr)).toFixed(3)),
      deltaECoveredTruVue: Number(Math.max(...recoveredRows.map((r) => r.dctErr)).toFixed(3)),
      eValueCovered: Number(Math.max(...recoveredRows.map((r) => r.ecErr)).toFixed(3)),
    },
  },
  directTruVueVsUncovered,
  displayValidation,
  recoveredCoveredVsTruVue,
  recoveredCoveredVsUncovered,
  loocvTruVueVsUncovered,
  loocvCoveredVsUncovered,
  irisesDirectionalCheck: irisesCheck,
  summary:
    `On 11 acrylic swatches (Zenodo 18957350), the display’s pigment curve scored ${displayValidation.glaze.mean} ΔE, simple mix ${displayValidation.blend.mean} and leaving the exposed colour alone ${displayValidation.unchanged.mean}. Lower is closer to the UV-filtered patch. The slider was fitted on the other ten each time.`,
};

writeFileSync(new URL('docs/data/validation.json', ROOT), JSON.stringify(result, null, 2) + '\n');
console.log('Wrote docs/data/validation.json');
console.log('Drawing methods on measured patches:', displayValidation.glaze, displayValidation.blend, displayValidation.unchanged);
console.log('Direct TruVue->Uncovered:', directTruVueVsUncovered.summary);
console.log('Measured pairs, LOOCV TruVue->Uncovered:', loocvTruVueVsUncovered.summary);
console.log('Exploratory reconstruction, LOOCV Covered->Uncovered:', loocvCoveredVsUncovered.summary);
console.log('Recovered Covered->TruVue:', recoveredCoveredVsTruVue.summary);
console.log('Recovered Covered->Uncovered:', recoveredCoveredVsUncovered.summary);
console.log('Irises check:', irisesCheck);
