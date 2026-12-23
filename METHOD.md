# Method

Written and committed before the validation data was downloaded. Results go in
[VALIDATION.md](VALIDATION.md). Changes made after this first commit are listed at the end.

## What the app claims

It shows a **reconstruction from evidence**, not a photo of the past. The museum photo is "today".
The app adds back colour that published research says was lost, and shows what more light would do.

## Colour model

1. Each pixel colour is turned into a smooth reflectance curve (380 to 730 nm, every 10 nm) that
   gives exactly that colour under D65 light. Method: smoothest curve on a hyperbolic tangent
   scale (S. A. Burns, "Numerical methods for smoothest reflectance reconstruction").
2. Kubelka-Munk, one constant: `K/S = (1 - R)^2 / 2R`. A lost glaze is added back as
   `K/S + amount x k(wavelength)`. A lost paint is mixed back in with separate K and S.
3. The new curve is turned back into a screen colour. Only the difference is applied to the photo,
   so "amount 0" returns the museum photo unchanged.

## Colorant curves

| Colorant | Curve used | What kind of evidence |
|---|---|---|
| Eosin (geranium lake) | Measured absorption of eosin Y dye dissolved in basic ethanol (PhotochemCAD, via omlc.org) | Measured, but dye in liquid, not lake in oil |
| Brazilwood lake | Bell curve centred at 560 nm, the peak reported for an alum lake of sappanwood | Peak measured by others; shape is our choice |
| Yellow lake | Bell curve centred at 420 nm (weld's luteolin is detected at 350 nm; lakes absorb further into violet and blue) | Our estimate |
| Madder lake | Bell curve centred near 525 nm, between the two bands reported for madder | Positions published; shape is our choice |
| Orpiment | Step from dark to bright around 480 nm, the inflection point reported for orpiment | Position measured by others; shape is our choice |

The **amount** of each colorant originally in a painting is not known. We choose it to give the
colour the researchers describe, and the app lets the visitor make it weaker or stronger.

## Which pixels get which colorant

From published element maps where they exist (bromine marks eosin and stays after the colour has
faded; arsenic marks orpiment; calcium marks the chalk left behind by a yellow lake). Maps are
lined up with the museum photo by scaling and shifting. Where no map covers an area, we draw it by
hand or select by colour, and the app says "our estimate".

## Light and time

* Dose = light level (lux) x 3,000 hours a year x years (the hours used by the Canadian
  Conservation Institute, CCI).
* Sensitivity comes from CCI "Light, ultraviolet and infrared": high (ISO Blue Wool 1 to 3) for
  most plant lakes and early synthetic dyes; medium (4 to 6) for alizarin and madder.
* CCI gives the dose for a "just noticeable fade" of each Blue Wool, with and without UV.
* **Our assumption:** the amount of colorant falls exponentially with dose. The rate is set so that
  a mid-strength swatch changes by CIELAB dE 1.7 (grey scale 4) at that dose.
* The band shown runs from the most to the least sensitive Blue Wool of the category. The middle
  line uses the middle one (2 for high, 5 for medium).
* Nobody knows the real light history of these paintings, so the history slider is "how much has
  faded", with no years on it. Years appear only in "your gallery".
* Orpiment changed by chemical reaction. We do not attach a light dose to it.

## Validation plan (fixed before looking at the data)

**Data:** "Fading of Madder Lake Pigment", Zenodo record 18957350, CC0: madder lake acrylic
swatches, each with a covered part, a part under UV-blocking glass and an open part, five CIELAB
readings each.

* **Test 1, colour path when fading.** For each swatch, start from the mean covered reading. The
  model removes colorant toward a white ground (assumed reflectance 0.88 at all wavelengths). One
  free number per swatch and condition: the fraction left. Report the dE*ab (CIE 1976) between the
  best prediction and the mean exposed reading.
* **Test 2, adding colour back, as the app does.** Start from the mean exposed reading, add the
  madder curve with one free amount, compare with the covered reading.
* **Baselines:** "no change at all", and a plain tint filter (straight blend toward white in screen
  RGB, one free number).
* We report mean, median and largest error for every method, whatever they are.

These tests check the colour path, not the speed of fading, and they use madder in acrylic, not
eosin in oil. No published numbers for the reconstructions of our three paintings were found, so
for those we only check direction: the model should turn the Irises background from near white
toward pink and blue petals toward purple.

## Changes after the first commit

Made while building the first screen, before the validation data was downloaded.

* Yellow lake curve moved from 380 to 420 nm: at 380 nm it made no visible difference on an
  ochre underpaint, which already absorbs violet.
* Restoring orpiment uses a paint that scatters 4 times as strongly as the layer now showing
  (our estimate). With equal scattering the highlights stayed ochre, not the bright yellow the
  research describes.


## Notes from the validation run

The covered section had three repeated lightness columns. The [report](VALIDATION.md) gives priority to the two conditions with directly observed coordinates, and labels the planned covered comparisons as exploratory. It reports an additional madder-curve removal check and an inverse sRGB baseline. All fitted amounts were selected with knowledge of the target swatch. The 3,000-hour exposure year is an assumption. The history slider is independent of that clock.

## Change after the validation run

* The petal strength in *Irises* went from 0.9 to 7. The bromine map is faint over most petals (its
  median weight is about 0.28), so at 0.9 the swatches still read as blue while the research
  describes purple. We compared 0.9, 2, 3, 4.5, 7, 10 and 14 by eye and chose 7 because purple is
  visible in the mapped petals. This is a choice of appearance. It is not a measurement, and it does
  not affect the madder comparison, which does not use this number.
* The colour swatches show the twentieth of each area that changes most. The rest changes less.
