# Before It Faded

**The wall behind Van Gogh's *Irises* used to be pink. Drag a line across the painting to see it.**

[**Open the site**](https://aarav-nagar.github.io/before-it-faded/) · [How it works](METHOD.md) · [How well it works](VALIDATION.md)

Choose **Try your own light** and then **Plan a gallery loan**. At 5,000 lux a 30-day show with eight hours of light a day uses eight times the exposure of a year at 50 lux for 3,000 hours. Enter 80,000 lux-hours for a previous loan. Now only one full day fits. Compare a shorter run with dimming the room or limiting daily light. This is a comparison, not a conservation limit.

![Irises: a pink reconstruction on the left, the museum photo today on the right](docs/screenshot.png)

## What it does

Some old paints fade in light. Before It Faded takes three famous flower paintings and shows one possible version of the color they lost, next to how they look today.

- **Drag the line** to compare then and now.
- **Change our guess.** Scientists found the red dye but not how strong it was, so you can set the strength yourself.
- **Try your own light.** Hang the paint in a dim gallery or by a bright window, then skip ahead 10 years.
- **See what is known.** Each change says what was measured and what we estimated.

## How do we know it was pink?

Van Gogh wrote about a "pink background", [The Met says](https://www.metmuseum.org/art/collection/search/436528), and conservators found a red dye in the paint that is left. The Met's researchers made their own digital version in 2015. This site lets anyone change the guesses.

## How it works

1. Published maps of the paint show where the dye was. Where there was no map, areas were marked by hand or picked by color.
2. A standard model of how paint absorbs light adds the dye back, pixel by pixel. The strength for the petals was chosen by eye so the purple would show.
3. For the fading test, light levels and fading speeds come from the Canadian Conservation Institute.

## How good is it?

**Treat the colors as a good guess, not the answer.** We tested the method on 11 published paint samples, comparing paint kept behind UV-blocking plastic with uncovered paint. Each method was allowed its best-fitting amount.

| Method | Average color error (lower is better) |
|---|---|
| **Fading the color:** simple blend | 1.71 |
| **Fading the color:** paint model | 2.39 |
| **Adding color back:** simple blend | 1.73 |
| **Adding color back:** paint model, as the site does | 2.52 |
| Doing nothing | 2.53 |

So on those samples the site's method was hardly better than doing nothing, and a simple blend did better. They are also a different paint from Van Gogh's. The research supports which way each color changed. Nobody knows the exact original colors.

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
