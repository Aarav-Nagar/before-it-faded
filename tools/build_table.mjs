// Writes docs/data/spectra.bin: a smooth reflectance curve for each of 17x17x17 screen colours,
// as unsigned 16-bit numbers (65535 = reflects everything).
import { writeFileSync } from 'node:fs';
import { GRID, smoothSpectrum, toLinear } from '../docs/js/core.js';

const out = new Uint16Array(GRID ** 3 * 36);
let n = 0;
for (let b = 0; b < GRID; b++)
  for (let g = 0; g < GRID; g++)
    for (let r = 0; r < GRID; r++, n++) {
      const R = smoothSpectrum([r, g, b].map((v) => toLinear(v / (GRID - 1))));
      out.set(R.map((v) => Math.max(1, Math.round(v * 65535))), n * 36);
    }
writeFileSync(new URL('../docs/data/spectra.bin', import.meta.url), Buffer.from(out.buffer));
console.log('wrote', n, 'curves');
