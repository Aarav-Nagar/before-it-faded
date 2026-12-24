# Before It Faded

[Open the interactive paintings](https://aarav-nagar.github.io/before-it-faded/) · [Method](METHOD.md) · [What the colour test showed](VALIDATION.md)

**Would you have guessed that the wall behind Van Gogh's *Irises* was pink?** Drag a line across three flower paintings to compare the museum photo with one possible reconstruction of the lost colour. Each change says what was measured and what we estimated.

![Irises with a pink reconstruction on the left and the museum photo on the right](docs/screenshot.png)

## Try it

1. Drag the line on *Irises*. Van Gogh wrote of a "pink background", [The Met says](https://www.metmuseum.org/art/collection/search/436528). The left side adds back a red dye that conservators found in the paint.
2. Open the close-up and move the strength slider. The published paper does not give the original strength, so this is our guess, and the one to challenge.
3. Choose "Try your own light" and press "10 years". The left side hung in a dim gallery, the right side by a bright window. Then change a room, the paint or the ultraviolet filter.
4. Open the Mignon still life. Its bright highlights broke down through a chemical reaction, so the app gives them no light clock. The yellow glaze in the shadows does fade with light.

## How it works

Each pixel gets a smooth reflectance curve that matches its colour. Kubelka-Munk theory then adds the absorption of the missing dye, in areas located by published element maps where those exist. WebGL draws the result, with a plain canvas fallback. Light doses and sensitivities come from the Canadian Conservation Institute.

## What is new here

The Met's researchers measured colours in the surviving paint and showed their own digital recolouring of both Van Gogh paintings in 2015. This page lets anyone change the guesses, see which parts were measured, and test the paint under different light.

## How good is it?

On 11 published madder swatches, a simple colour blend fit better than the pigment model: mean colour error 1.71 against 2.39. Leaving the colour alone scored 2.53. Adding the lost colour back, as the app does, scored 2.52, hardly better than doing nothing. Those swatches are madder in acrylic, a different material from Van Gogh's eosin in oil. The research supports the direction of each change. The exact original colours are unknown.

## Run the checks

You need Node 22 and Python 3.

```sh
npm test
pip install playwright pillow numpy
python -m playwright install chromium
npm run validate
npm run check
npm run serve
```

## Credits

Paintings: The Metropolitan Museum of Art (CC0) and Rijksmuseum (Public Domain). Research: Centeno and others (2017) and De Keyser and others (2022), both CC BY 4.0; their element maps were used to make the masks. Swatch data: [Fading of Madder Lake Pigment](https://doi.org/10.5281/zenodo.18957350) (CC0). Fonts: IBM Plex, SIL Open Font Licence.

At Aarav Nagar's request, Claude Code, Gemini in Antigravity and OpenAI Codex helped develop the software, tests, analysis, text and demo. The demo narration uses a synthetic Piper voice. Code is under the [MIT licence](LICENSE).
