// Colour science used by the app, the table builder, the validation and the tests.
// Spectra are arrays of 36 numbers: 380 to 730 nm, every 10 nm.

export const WAVELENGTHS = Array.from({ length: 36 }, (_, i) => 380 + 10 * i);
const N = WAVELENGTHS.length;

// CIE standard illuminant D65.
const D65 = [
  49.98, 54.65, 82.75, 91.49, 93.43, 86.68, 104.87, 117.01, 117.81, 114.86, 115.92, 108.81,
  109.35, 107.8, 104.79, 107.69, 104.41, 104.05, 100.0, 96.33, 95.79, 88.69, 90.01, 89.6,
  87.7, 83.29, 83.7, 80.03, 80.21, 82.28, 78.28, 69.72, 71.61, 74.35, 61.6, 69.89,
];

// CIE 1931 2 degree observer, multi-lobe Gaussian fit (Wyman, Sloan and Shirley, JCGT 2013).
const lobe = (x, mu, s1, s2) => Math.exp(-0.5 * ((x - mu) / (x < mu ? s1 : s2)) ** 2);
const cmf = (l) => [
  1.056 * lobe(l, 599.8, 37.9, 31.0) + 0.362 * lobe(l, 442.0, 16.0, 26.7) - 0.065 * lobe(l, 501.1, 20.4, 26.2),
  0.821 * lobe(l, 568.8, 46.9, 40.5) + 0.286 * lobe(l, 530.9, 16.3, 31.1),
  1.217 * lobe(l, 437.0, 11.8, 36.0) + 0.681 * lobe(l, 459.0, 26.0, 13.8),
];

const weights = WAVELENGTHS.map((l, i) => cmf(l).map((v) => v * D65[i]));
const sumY = weights.reduce((a, w) => a + w[1], 0);
export const WHITE = [0, 1, 2].map((c) => weights.reduce((a, w) => a + w[c], 0) / sumY);

// XYZ to linear sRGB, then each row scaled so that a perfect white gives exactly (1, 1, 1).
const M = [
  [3.2406, -1.5372, -0.4986],
  [-0.9689, 1.8758, 0.0415],
  [0.0557, -0.204, 1.057],
];
const white = M.map((r) => r[0] * WHITE[0] + r[1] * WHITE[1] + r[2] * WHITE[2]);
// T[c][i]: how much reflectance at wavelength i adds to linear channel c.
export const T = M.map((r, c) =>
  weights.map((w) => (r[0] * w[0] + r[1] * w[1] + r[2] * w[2]) / sumY / white[c]),
);

export const toLinear = (v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
export const toGamma = (v) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

export const ks = (R) => (1 - R) ** 2 / (2 * R);
export const reflectance = (x) => 1 + x - Math.sqrt(x * x + 2 * x);

export function spectrumToRgb(R, offset = 0) {
  let r = 0, g = 0, b = 0;
  for (let i = 0; i < N; i++) {
    const v = R[offset + i];
    r += T[0][i] * v;
    g += T[1][i] * v;
    b += T[2][i] * v;
  }
  return [toGamma(clamp(r)), toGamma(clamp(g)), toGamma(clamp(b))];
}

// Hold the dates and hours fixed. The room is the control, not a second loan.
export function compareLoan(dim, room, setting, days, opening, priorDose = 0) {
  const base = loanPlan(dim, room, days, opening, priorDose);
  const plan = loanPlan(dim, setting, days, opening, priorDose);
  const hours = p => Math.min(days, p.maxDays) * opening;
  const threshold = plan.maxLux >= 1 && plan.maxLux < room ? plan.maxLux : null;
  return {
    ...plan, threshold, roomHours: hours(base), viewingHours: hours(plan),
    gainedHours: hours(plan) - hours(base), totalHours: days * opening,
  };
}

export function spectrumToXyz(R) {
  return [0, 1, 2].map((c) => weights.reduce((a, w, i) => a + w[c] * R[i], 0) / sumY);
}

export function xyzToLab([x, y, z]) {
  const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
  const fx = f(x / WHITE[0]), fy = f(y / WHITE[1]), fz = f(z / WHITE[2]);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

export function labToXyz([L, a, b]) {
  const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200;
  const g = (f) => (f ** 3 > 216 / 24389 ? f ** 3 : (116 * f - 16) / (24389 / 27));
  return [g(fx) * WHITE[0], g(fy) * WHITE[1], g(fz) * WHITE[2]];
}

export const rgbToLab = (rgb) => {
  const lin = rgb.map(toLinear);
  // Invert the scaled matrix by going through the unscaled sRGB one.
  const v = lin.map((x, c) => x * white[c]);
  return xyzToLab([
    0.4124 * v[0] + 0.3576 * v[1] + 0.1805 * v[2],
    0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2],
    0.0193 * v[0] + 0.1192 * v[1] + 0.9505 * v[2],
  ]);
};

export const xyzToLinearRgb = (xyz) =>
  M.map((r, c) => (r[0] * xyz[0] + r[1] * xyz[1] + r[2] * xyz[2]) / white[c]);

export const deltaE = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);

function solve(A, b) {
  const n = b.length;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    [b[c], b[p]] = [b[p], b[c]];
    for (let r = c + 1; r < n; r++) {
      const f = A[r][c] / A[c][c];
      if (!f) continue;
      for (let k = c; k < n; k++) A[r][k] -= f * A[c][k];
      b[r] -= f * b[c];
    }
  }
  for (let r = n - 1; r >= 0; r--) {
    for (let k = r + 1; k < n; k++) b[r] -= A[r][k] * b[k];
    b[r] /= A[r][r];
  }
  return b;
}

// Smoothest reflectance (on a hyperbolic tangent scale) with a given linear sRGB colour.
// S. A. Burns, "Numerical methods for smoothest reflectance reconstruction", method LHTSS.
export function smoothSpectrum(linear) {
  const rgb = linear.map((v) => clamp(v, 0.0005, 0.9995));
  const z = new Array(N).fill(0);
  const lambda = [0, 0, 0];
  for (let it = 0; it < 100; it++) {
    const J = Array.from({ length: N + 3 }, () => new Array(N + 3).fill(0));
    const F = new Array(N + 3).fill(0);
    for (let i = 0; i < N; i++) {
      const t = Math.tanh(z[i]), s = 1 - t * t;
      const d = i === 0 || i === N - 1 ? 2 : 4;
      const tl = T[0][i] * lambda[0] + T[1][i] * lambda[1] + T[2][i] * lambda[2];
      F[i] = d * z[i] - (i > 0 ? 2 * z[i - 1] : 0) - (i < N - 1 ? 2 * z[i + 1] : 0) + (s / 2) * tl;
      J[i][i] = d - s * t * tl;
      if (i > 0) J[i][i - 1] = -2;
      if (i < N - 1) J[i][i + 1] = -2;
      for (let c = 0; c < 3; c++) {
        J[i][N + c] = (s / 2) * T[c][i];
        J[N + c][i] = (s / 2) * T[c][i];
        F[N + c] += T[c][i] * ((t + 1) / 2);
      }
    }
    for (let c = 0; c < 3; c++) F[N + c] -= rgb[c];
    if (F.every((v) => Math.abs(v) < 1e-9)) return z.map((v) => (Math.tanh(v) + 1) / 2);
    const step = solve(J, F.map((v) => -v));
    // Shorten very long Newton steps so that saturated colours still converge.
    const size = Math.max(...step.slice(0, N).map(Math.abs));
    const a = size > 2 ? 2 / size : 1;
    for (let i = 0; i < N; i++) z[i] += a * step[i];
    for (let c = 0; c < 3; c++) lambda[c] += a * step[N + c];
  }
  return z.map((v) => (Math.tanh(v) + 1) / 2);
}

// ---------- Colorants ----------

const bell = (peak, width) => WAVELENGTHS.map((l) => Math.exp(-0.5 * ((l - peak) / width) ** 2));
const unit = (a) => {
  const m = Math.max(...a);
  return a.map((v) => v / m);
};

// Eosin Y in basic ethanol, molar extinction every 10 nm, divided by its largest sample
// (PhotochemCAD data as published at omlc.org/spectra/PhotochemCAD/html/061.html).
// Filled from data/eosin.json by setEosin so that the numbers live in one place.
let eosin = null;
export const setEosin = (values) => {
  eosin = unit(values.map((v) => Math.max(0, v)));
};

export const curve = {
  eosin: () => eosin,
  brazilwood: () => bell(560, 50),
  yellowlake: () => bell(420, 55),
  madder: () => unit(bell(514, 30).map((v, i) => v + bell(549, 30)[i])),
  // Bright paint: dark below 480 nm, bright above.
  orpimentPaint: () => WAVELENGTHS.map((l) => 0.06 + 0.72 / (1 + Math.exp(-(l - 480) / 12))),
};

// Add a glaze: more colorant means more absorption over scattering.
export const addGlaze = (R, k, amount) => R.map((v, i) => reflectance(ks(v) + amount * k[i]));
// Mix a paint back in (two-constant mixing). The bright paint scatters light more strongly than
// what now shows, so it takes over faster than its share. The factor is our estimate.
export const PAINT_SCATTER = 4;
export const mixKs = (under, over, w) => {
  const s = Math.min(1, Math.max(0, w));
  return ((1 - s) * under + s * PAINT_SCATTER * over) / (1 - s + s * PAINT_SCATTER);
};
export const mixPaint = (R, paint, w) => R.map((v, i) => reflectance(mixKs(ks(v), ks(paint[i]), w)));

// ---------- Light dose ----------

export const HOURS_PER_YEAR = 3000; // CCI's assumption: 8 hours of light a day.

// Mlx h for a "just noticeable fade" of ISO Blue Wool 1 to 8 (CCI Table 4).
export const BLUE_WOOL_DOSE = {
  uv: [0.22, 0.6, 1.5, 3.5, 8, 20, 50, 120],
  noUv: [0.3, 1, 3, 10, 30, 100, 300, 1000],
};

// Blue Wool numbers in each sensitivity group: most sensitive, middle, least sensitive.
export const SENSITIVITY = {
  high: { wool: [1, 2, 3], label: 'high (Blue Wool 1 to 3)' },
  medium: { wool: [4, 5, 6], label: 'medium (Blue Wool 4 to 6)' },
  low: { wool: [7, 7.5, 8], label: 'low (Blue Wool 7 and 8)' },
};

export const doseMlxh = (lux, years) => (lux * HOURS_PER_YEAR * years) / 1e6;

const woolDose = (table, n) =>
  Number.isInteger(n) ? table[n - 1] : Math.sqrt(table[Math.floor(n) - 1] * table[Math.ceil(n) - 1]);

export const JUST_NOTICEABLE = 1.7; // CIELAB dE at grey scale 4.

// Fraction of a swatch's colorant that must go before the change reaches grey scale 4.
export function noticeableLoss(k) {
  const paper = new Array(N).fill(0.85);
  const at = (amount) => xyzToLab(spectrumToXyz(addGlaze(paper, k, amount)));
  // A mid-strength swatch: the colorant amount that darkens white paper to about L* 65.
  let lo = 0, hi = 50;
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (at(mid)[0] > 65) lo = mid;
    else hi = mid;
  }
  const amount = lo, start = at(amount);
  let a = 0, b = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (a + b) / 2;
    if (deltaE(start, at(amount * (1 - mid))) < JUST_NOTICEABLE) a = mid;
    else b = mid;
  }
  return a;
}

// Fraction of colorant left after a dose, assuming exponential loss.
export function remaining(dose, sensitivity, uv, loss) {
  const table = uv ? BLUE_WOOL_DOSE.uv : BLUE_WOOL_DOSE.noUv;
  const [most, middle, least] = SENSITIVITY[sensitivity].wool.map((n) => {
    const tau = woolDose(table, n) / -Math.log(1 - loss);
    return Math.exp(-dose / tau);
  });
  return { low: most, mid: middle, high: least };
}

// ---------- Look-up table of colour changes ----------

export const GRID = 17; // colour nodes per channel
export const LEVELS = 9; // strength steps from none to full

// spectra: Float32Array of GRID^3 * 36 reflectances, red fastest.
// Returns Float32Array of (new colour - old colour), GRID x GRID x (GRID*LEVELS) x 4.
export function buildLut(spectra, layer, amount, out = new Float32Array(GRID ** 3 * LEVELS * 4)) {
  const nodes = GRID ** 3;
  const isBlend = layer.kind === 'blend';
  const physKind = isBlend ? (layer.baseKind ?? 'glaze') : layer.kind;
  const k = physKind === 'glaze' ? curve[layer.colorant]() : null;
  const paint = physKind === 'paint' ? curve[layer.colorant]().map(ks) : null;
  const paper = new Array(N).fill(0.85);
  const dyeRgb = isBlend
    ? spectrumToRgb(k ? addGlaze(paper, k, amount) : curve[layer.colorant]())
    : null;
  const base = new Float32Array(nodes * 3);
  const mixed = new Float32Array(N);
  const x = new Float32Array(N);
  for (let n = 0; n < nodes; n++) {
    base.set(spectrumToRgb(spectra, n * N), n * 3);
    for (let i = 0; i < N; i++) x[i] = ks(spectra[n * N + i]);
    for (let level = 1; level < LEVELS; level++) {
      const s = (level / (LEVELS - 1)) * amount;
      let rgb;
      if (isBlend) {
        const w = clamp((level / (LEVELS - 1)) * (physKind === 'paint' ? 0.72 : Math.min(0.65, 0.22 + 0.055 * amount)));
        rgb = [0, 1, 2].map((c) => clamp(base[n * 3 + c] * (1 - w) + dyeRgb[c] * w));
      } else {
        for (let i = 0; i < N; i++) {
          const q = k ? x[i] + s * k[i] : mixKs(x[i], paint[i], s);
          mixed[i] = reflectance(q);
        }
        rgb = spectrumToRgb(mixed);
      }
      const at = (level * nodes + n) * 4;
      for (let c = 0; c < 3; c++) out[at + c] = rgb[c] - base[n * 3 + c];
    }
  }
  return out;
}

// The same look-up the shader does, for tests and text descriptions.
export function sampleLut(lut, rgb, strength) {
  const p = rgb.map((v) => clamp(v) * (GRID - 1));
  const s = clamp(strength) * (LEVELS - 1);
  const i = [...p, s].map((v, d) => Math.min(Math.floor(v), (d < 3 ? GRID : LEVELS) - 2));
  const f = [...p, s].map((v, d) => v - i[d]);
  const out = [0, 0, 0];
  for (let corner = 0; corner < 16; corner++) {
    const at = i.map((v, d) => v + ((corner >> d) & 1));
    const w = f.reduce((a, v, d) => a * ((corner >> d) & 1 ? v : 1 - v), 1);
    const o = (((at[3] * GRID + at[2]) * GRID + at[1]) * GRID + at[0]) * 4;
    for (let c = 0; c < 3; c++) out[c] += w * lut[o + c];
  }
  return rgb.map((v, c) => clamp(v + out[c]));
}

// Plain colour name for text descriptions.
export function colourName(rgb) {
  const [L, a, b] = rgbToLab(rgb);
  const C = Math.hypot(a, b);
  const h = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
  const light = L > 80 ? 'very light ' : L > 65 ? 'light ' : L < 30 ? 'dark ' : '';
  if (C < 8) return L > 85 ? 'white' : L > 70 ? 'off-white' : L < 25 ? 'near black' : light + 'grey';
  const tint = C < 16 ? 'greyish ' : '';
  let hue;
  if (h < 45 || h >= 340) hue = L > 62 ? 'pink' : C > 30 ? 'red' : 'reddish brown';
  else if (h < 75) hue = L > 60 ? 'orange' : 'brown';
  else if (h < 105) hue = L > 70 ? 'yellow' : 'ochre';
  else if (h < 190) hue = 'green';
  else if (h < 285) hue = 'blue';
  else if (h < 325) hue = 'purple';
  else hue = L > 62 ? 'pink' : 'reddish purple';
  return light + tint + hue;
}

// Compare a visiting gallery's loan request against a year in the dimmer room.
export function loanPlan(dim, bright, days, opening, priorDose = 0) {
  const budget = Math.max(0, dim * HOURS_PER_YEAR - priorDose);
  const requested = days * opening * bright;
  const maxDays = Math.floor(budget / (opening * bright));
  return { budget, requested, maxDays, maxLux: Math.floor(budget / (days * opening)) };
}
