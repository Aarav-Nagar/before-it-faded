# Before It Faded

**The wall behind Van Gogh's *Irises* used to be pink. Drag a line across the painting to see it.**

[**Open the site**](https://aarav-nagar.github.io/before-it-faded/) · [How it works](METHOD.md) · [How well it works](VALIDATION.md)

Choose **Try your own light** and then **Plan a gallery loan**. At 5,000 lux a 30-day show with eight hours of light a day uses eight times the exposure of a year at 50 lux for 3,000 hours. Enter 80,000 lux-hours for a previous loan. Now only one full day fits. Compare a shorter run with dimming the room or limiting daily light. This is a comparison, not a conservation limit.

![Irises: a pink reconstruction on the left, the museum photo today on the right](docs/screenshot.png)

## What it does

Some old paints fade in light. Before It Faded takes three famous flower paintings and shows one possible version of the color they lost, next to how they look today.

- **Drag the line** to compare then and now, or switch the **Reconstruction model** (`Kubelka-Munk` vs. `Simple sRGB mix`) to see live CIELAB $\Delta E$ model uncertainty.
- **Change our guess.** Scientists found the red dye but not how strong it was, so you can set the strength yourself.
- **Try your own light.** Hang the paint in a dim gallery or by a bright window, then skip ahead 10 years.
- **See what is known.** Each change says what was measured and what we estimated.

## How do we know it was pink?

Van Gogh wrote about a "pink background", [The Met says](https://www.metmuseum.org/art/collection/search/436528), and conservators found a red dye in the paint that is left. The Met's researchers made their own digital version in 2015. This site lets anyone change the guesses.

## How it works

1. Published maps of the paint show where the dye was. Where there was no map, areas were marked by hand or picked by color.
2. A standard model of how paint absorbs light adds the dye back, pixel by pixel (and the viewer lets you compare against a linear sRGB dye mix with live $\Delta E$ readouts). The strength for the petals was chosen by eye so the purple would show.
3. For the fading test, light levels and fading speeds come from the Canadian Conservation Institute.

## How good is it?

**Treat the colors as a good guess, not the answer.** We tested the method on 11 published acrylic swatches (Zenodo 18957350) under both blind leave-one-swatch-out cross-validation (no target peeking) and per-swatch white-ground fits:

| Test (mean $\Delta E$, lower is closer) | Opaque-matrix K-M | Simple RGB blend | White-ground (0.88) K-M | Doing nothing |
|---|---:|---:|---:|---:|
| **Blind LOOCV (`TruVue -> Uncovered`)** | **2.08** | 2.14 | 2.53 | 2.53 |
| **Blind LOOCV (`Covered -> Uncovered`)** | **2.63** | 4.06 | 4.90 | 4.87 |
| **Per-swatch target fit (`TruVue -> Uncovered`)** | — | **1.71** | 2.39 | 2.53 |
| **Per-swatch restoration fit (`TruVue -> Uncovered`)** | — | **1.73** | 2.52 | 2.53 |

When the ground is forced to bright white (`0.88`), Kubelka-Munk barely beats doing nothing on opaque paint films (`2.52` vs `2.53`); calibrating an opaque binder matrix (`g` fit strictly out-of-sample on the other 10 swatches) makes Kubelka-Munk outperform simple RGB blending out-of-sample (`2.08` vs `2.14`, and `2.63` vs `4.06` across `Covered -> Uncovered`). Acrylic swatches differ from historical oil paint, so oil-original accuracy remains unmeasured.

## Run it on your computer

You need Node 22 and Python 3.

```sh
npm run serve
npm test
```

For the browser checks, also run `pip install playwright pillow numpy` and `python -m playwright install chromium`, then `npm run validate` and `npm run check`.

## Credits

- **Paintings:** The Metropolitan Museum of Art (CC0) and Rijksmuseum (Public Domain).
- **Research:** Centeno and others (2017) and De Keyser and others (2022), both CC BY 4.0. Their maps were used to find where the dye was.
- **Paint samples:** [Fading of Madder Lake Pigment](https://doi.org/10.5281/zenodo.18957350) (CC0). **Font:** IBM Plex, SIL Open Font License.
- **AI help:** Claude Code, Gemini in Antigravity and OpenAI Codex helped with the software, tests, analysis, text and demo, at Aarav Nagar's request. The demo voice is computer generated.
- **Code:** [MIT](LICENSE).
