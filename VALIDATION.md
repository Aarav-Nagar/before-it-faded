# What the colour test showed

**The simple sRGB blend fit the 11 swatches better than the pigment model.** In the direct comparison of UV-filtered and uncovered areas, mean colour error was 1.71 for the blend, 2.39 for the Kubelka-Munk fade and 2.53 for leaving the colour alone. Adding the madder curve back scored 2.52, compared with 1.73 for the inverse blend. Lower is closer.

These are best fits to the same swatches used to choose the amount of change. There is one fitted parameter per swatch for each method except no change. This experiment tests which colours the model can reach. It cannot establish the rate of fading or the original colour of a painting. The swatches are madder in acrylic. Van Gogh's eosin in oil is a different material.

## Reproduce the comparison

The [method and initial analysis plan](METHOD.md) precede the test. Run `npm run validate` with Node, Python, Pillow and NumPy installed. [The script](tools/validate.mjs) reads the two CC0 measurement files in [tests/fixtures](tests/fixtures) and local colour tables, then writes [the full results](docs/data/validation.json). The values below use CIE 1976 ΔE*ab. Each section of each swatch contributes one mean of five measurements.

## Why the main comparison changed

The University of Oslo dataset [Fading of Madder Lake Pigment](https://doi.org/10.5281/zenodo.18957350) describes 11 swatches on a windowsill for about two months. One section was covered, one was under UV-filtering Tru Vue acrylic and one was exposed. Two issues complicate the planned comparisons with the covered area.

- The three covered colour columns repeat the lightness values. The two chromatic coordinates are unavailable.
- The reported E-value columns appear in a different sample order. Matching vector lengths for both directly observed conditions gives a one-to-one correspondence for the 55 readings, with a maximum combined discrepancy of 0.0088.

The **primary comparison** uses the two sections with direct readings. These are adjacent sections exposed under two conditions. Treating UV-filtered colour as the starting point is a modelling convention, not a time series.

The **exploratory comparisons** below estimate the missing coordinates from lightness, two reported colour distances and a reordered E value. The largest absolute residuals are 0.417, 0.070 and 0.421 respectively for the two distances and E. Those reconstructed coordinates are uncertain and partly depend on the exposed readings. Keep them separate from the direct comparison.

## 1. Direct UV-filtered (`TruVue`) vs. Open (`Uncovered`)

| Method | Mean $\Delta E$ | Median $\Delta E$ | Largest $\Delta E$ | Free parameters / swatch |
|---|---:|---:|---:|---|
| Baseline: no change | 2.53 | 2.34 | 4.64 | 0 |
| Baseline: straight sRGB blend toward white | 1.71 | 1.38 | 3.47 | 1 |
| Test 1: Kubelka-Munk fade toward 0.88 white ground | 2.39 | 2.27 | 4.61 | 1 (fraction left) |
| Test 1 (curve): subtract madder curve toward 0.88 | 2.52 | 2.34 | 4.64 | 1 (amount removed) |
| Test 2: add madder curve back (app method) | 2.52 | 2.34 | 4.64 | 1 (amount added) |
| Baseline: inverse sRGB blend from white | 1.73 | 1.38 | 3.55 | 1 |

## 2. Exploratory covered estimate vs. UV-filtered (`TruVue`)

| Method | Mean $\Delta E$ | Median $\Delta E$ | Largest $\Delta E$ | Free parameters / swatch |
|---|---:|---:|---:|---|
| Baseline: no change | 2.92 | 2.69 | 5.94 | 0 |
| Baseline: straight sRGB blend toward white | 2.52 | 2.64 | 5.30 | 1 |
| Test 1: Kubelka-Munk fade toward 0.88 white ground | 2.92 | 2.69 | 5.94 | 1 |
| Test 1 (curve): subtract madder curve toward 0.88 | 2.92 | 2.69 | 5.94 | 1 |
| Test 2: add madder curve back (app method) | 2.92 | 2.69 | 5.94 | 1 |
| Baseline: inverse sRGB blend from white | 2.56 | 2.66 | 5.45 | 1 |

## 3. Exploratory covered estimate vs. Open (`Uncovered`)

| Method | Mean $\Delta E$ | Median $\Delta E$ | Largest $\Delta E$ | Free parameters / swatch |
|---|---:|---:|---:|---|
| Baseline: no change | 4.87 | 5.17 | 7.42 | 0 |
| Baseline: straight sRGB blend toward white | 3.63 | 3.91 | 6.37 | 1 |
| Test 1: Kubelka-Munk fade toward 0.88 white ground | 4.86 | 5.17 | 7.42 | 1 |
| Test 1 (curve): subtract madder curve toward 0.88 | 4.87 | 5.17 | 7.42 | 1 |
| Test 2: add madder curve back (app method) | 4.87 | 5.17 | 7.42 | 1 |
| Baseline: inverse sRGB blend from white | 3.76 | 4.02 | 6.62 | 1 |

## Interpretation

The fade model pulls reflectance toward an assumed bright, neutral ground. Several exposed areas in this sample became darker. A one-parameter fade cannot reproduce all the changes in lightness and chroma at once. These results leave the white-ground assumption, the pigment curve, the sampling of uneven paint and the effect of the medium unresolved. The comparison is too small to identify a cause.

## Directional check on *Irises*

The validation script samples the colour lookup tables on a 300-pixel-wide image. In the petal mask, 5,829 sampled pixels shifted toward red (positive change in a*, mean ΔE 8.40). In the wall mask, 39,485 sampled pixels shifted toward red and became darker (mean ΔE 6.25). The script uses mask levels above 25 out of 255, with assumed strengths of 7 for the flowers and 0.14 for the wall.

This is a check of the intended direction in the colour code. It cannot tell us how much red originally survived in a particular brushstroke. Browser tests separately exercise the WebGL and Canvas display paths.
