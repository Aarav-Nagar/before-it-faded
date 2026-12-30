# Before It Faded

**Van Gogh called the wall behind his *Irises* pink. Today it looks almost white. Drag a line across the painting to see one possible version of what he saw.**

[**Open the site**](https://aarav-nagar.github.io/before-it-faded/) · [How it works](METHOD.md) · [How well it works](VALIDATION.md)

Drag the line first, then change how strong the pink was. Next, choose **Test gallery lighting** and **50 years** to watch new paint fade in two rooms.

![Irises: a pink reconstruction on the left, the museum photo today on the right](docs/screenshot.png)

## What it does

Some old paints fade in light. Before It Faded takes three famous flower paintings and shows one possible version of the color they lost, next to how they look today.

- **Drag the line** to compare then and now, or switch the **Reconstruction model** (`Kubelka-Munk` vs. `Simple sRGB mix`) to see live CIELAB $\Delta E$ model uncertainty.
- **Change our guess.** Scientists found the red dye but not how strong it was, so you can set the strength yourself.
- **Test gallery lighting.** Hang the paint in a dim gallery or by a bright window, then skip ahead 10 years.
- **Plan a gallery loan.** A 30-day show at 5,000 lux fits just three full days under the example budget. Compare 50 lux to keep all 240 hours, then try 625 and 626 lux to find the boundary. Add 80,000 lux-hours for a previous loan. The ceiling drops to 291 lux. This exercise compares light doses only. It cannot set a safe light level.
- **See what is known.** Each change says what was measured and what we estimated.

## Why we think it was pink

Van Gogh wrote about a "pink background", [The Met says](https://www.metmuseum.org/art/collection/search/436528), and conservators found a red dye in the paint that is left. The Met's researchers made their own digital version in 2015. This site lets anyone change the guesses.

## How it works

1. Published maps of the paint show where the dye was. Where there was no map, areas were marked by hand or picked by color.
2. A standard model of how paint absorbs light adds the dye back, pixel by pixel (and the viewer lets you compare against a linear sRGB dye mix with live $\Delta E$ readouts). The strength for the petals was chosen by eye so the purple would show.
3. For the fading test, light levels and fading speeds come from the Canadian Conservation Institute.

## How good is it?

**Would you add the red back?** In the [paint test](https://aarav-nagar.github.io/before-it-faded/#swatchTest), leave the pigment slider at 50%. Error drops from 1.39 to 1.33 on sample 10. Switch to sample 6 without moving it. The error doubles from 0.57 to 1.14. These are tiny colour distances. The numbers make the change easier to judge than a monitor does.

We ran the same two methods that draw the reconstruction on [11 measured acrylic swatches](https://doi.org/10.5281/zenodo.18957350). Could one amount of red, chosen on ten, bring the exposed patch of the eleventh closer to its UV-filtered neighbour? Both methods picked **zero in every round**. Each tied the unchanged baseline at 2.53 ΔE. That leaves the painting's colour strength an artistic and historical hypothesis.

A separate experiment predicts fading in the other direction. An opaque-paint model scored 2.08 against 2.14 for mixing with white. Neither draws these paintings. The [full comparison](VALIDATION.md) separates measured patches, fitted examples and reconstructed data. How accurately we recover colour in aged oil remains unknown.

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
