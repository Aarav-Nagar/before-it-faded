// Words and sources. Every statement about a painting comes from the source named beside it.
// certainty: "measured" (instruments on this painting or sample), "estimate" (someone's judgement,
// ours is said to be ours), "direction" (we know which way it changed, not by how much).

export const SOURCES = {
  centeno: {
    short: 'Centeno and others, Heritage Science 5:18 (2017)',
    title: "Van Gogh's Irises and Roses: the contribution of chemical analyses and imaging to the assessment of color changes in the red lake pigments",
    url: 'https://doi.org/10.1186/s40494-017-0131-8',
    licence: 'CC BY 4.0',
  },
  met: {
    short: "The Met's page on Irises, quoting Van Gogh",
    title: 'Vincent van Gogh, Irises, 58.187',
    url: 'https://www.metmuseum.org/art/collection/search/436528',
  },
  dekeyser: {
    short: 'De Keyser and others, Science Advances 8 (2022)',
    title: 'Reviving degraded colors of yellow flowers in 17th century still life paintings with macro- and microscale chemical imaging',
    url: 'https://doi.org/10.1126/sciadv.abn6344',
    licence: 'CC BY 4.0',
  },
  cci: {
    short: 'Canadian Conservation Institute, "Light, ultraviolet and infrared"',
    title: 'Agent of deterioration: light, ultraviolet and infrared',
    url: 'https://www.canada.ca/en/conservation-institute/services/agents-deterioration/light.html',
  },
  eosin: {
    short: 'PhotochemCAD eosin Y spectrum, via omlc.org',
    url: 'https://omlc.org/spectra/PhotochemCAD/html/061.html',
  },
  sappan: {
    short: 'Natural lake pigments from Caesalpinia sappan (absorption peaks of the alum lake)',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC13019218/',
  },
  weld: {
    short: 'Weld yellow lake study, Heritage 4 (2021), article 26',
    url: 'https://www.mdpi.com/2571-9408/4/1/26',
  },
  madder: {
    short: 'Multimodal imaging study reporting madder lake bands near 514 and 549 nm',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5686187/',
  },
  orpiment: {
    short: 'Study reporting the orpiment inflection point near 480 nm',
    url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC8433800/',
  },
  burns: {
    short: 'S. A. Burns, smoothest reflectance reconstruction',
    url: 'http://scottburns.us/reflectance-curves-from-srgb/',
  },
};

export const PIGMENTS = {
  eosin: { name: 'Eosin (geranium lake)', colorant: 'eosin', sensitivity: 'high', note: 'An early synthetic red dye made into paint.' },
  brazilwood: { name: 'Brazilwood lake', colorant: 'brazilwood', sensitivity: 'high', note: 'A red made from the wood of a tree.' },
  yellowlake: { name: 'Yellow lake', colorant: 'yellowlake', sensitivity: 'high', note: 'A see-through yellow made from plants.' },
  madder: { name: 'Madder lake', colorant: 'madder', sensitivity: 'medium', note: 'A red made from the root of the madder plant.' },
  steadyRed: { name: 'A lightfast red of the same shade', colorant: null, sensitivity: 'low', note: 'A stand-in for a modern red made to resist light.' },
  steadyYellow: { name: 'A lightfast yellow of the same shade', colorant: null, sensitivity: 'low', note: 'A stand-in for a modern yellow made to resist light.' },
};

export const PAINTINGS = [
  {
    id: 'irises',
    title: 'Irises',
    artist: 'Vincent van Gogh',
    date: '1890',
    medium: 'Oil on canvas',
    museum: 'The Metropolitan Museum of Art, New York',
    accession: '58.187',
    credit: 'Gift of Adele R. Levy, 1958',
    licence: 'Public domain image, released CC0 by The Met',
    link: 'https://www.metmuseum.org/art/collection/search/436528',
    source: 'centeno',
    summary: 'The flowers were more purple and the wall behind them was pink. A red dye in the paint has faded.',
    assume: 'we make the whole wall one even pink. Van Gogh called the background pink, but the lab-tested sample comes from the left edge.',
    credit2: 'The Met showed its own recolouring in 2015, from colours measured in the paint. The paper does not list them, so the strengths here are ours to guess and yours to change.',
    close: 'Flowers',
    layers: [
      {
        key: 'petals', name: 'Purple in the petals', pigment: 'eosin', kind: 'glaze', amount: 7,
        area: 'petals', dye: 'red dye in the petals',
        changed: 'Purple paint now looks blue, because the red half of the mix has faded and the cobalt blue is left.',
        know: 'Paint samples show eosin red mixed with blue. Bromine is part of eosin and stays after the colour goes, and a scan of the whole painting maps it.',
        sure: [
          ['measured', 'Which red: found in paint samples.'],
          ['measured', 'Where: the published bromine map, lined up with the photo by us.'],
          ['estimate', 'How strong it was: our choice, to reach the purple the researchers describe.'],
        ],
      },
      {
        key: 'wall', name: 'Pink in the wall', pigment: 'eosin', kind: 'glaze', amount: 0.14,
        area: 'wall behind the flowers',
        changed: 'A pink background now looks almost white.',
        know: 'The Met quotes Van Gogh describing “violet” flowers on a “pink background”. A sample from the left edge shows a pink layer whose top has turned white. Both are one layer: the red at the top faded.',
        sure: [
          ['measured', 'Which red: eosin, confirmed by two lab tests on a sample.'],
          ['estimate', 'Where: we assume an even pink over the whole pale wall. The bromine scan shows no clear signal there.'],
          ['estimate', 'How strong it was: our choice of a pale pink.'],
        ],
      },
    ],
  },
  {
    id: 'roses',
    title: 'Roses',
    artist: 'Vincent van Gogh',
    date: '1890',
    medium: 'Oil on canvas',
    museum: 'The Metropolitan Museum of Art, New York',
    accession: '1993.400.5',
    credit: 'The Walter H. and Leonore Annenberg Collection, Gift of Walter H. and Leonore Annenberg, 1993, Bequest of Walter H. Annenberg, 2002',
    licence: 'Public domain image, released CC0 by The Met',
    link: 'https://www.metmuseum.org/art/collection/search/436534',
    source: 'centeno',
    summary: 'Research found pink in these white roses and on their table. We estimate how far it spread.',
    assume: 'which strokes were pink. The red was mapped in one area, and we guessed the rest.',
    credit2: 'The Met showed its own recolouring in 2015. The strengths here are ours to guess and yours to change.',
    close: 'Mapped area',
    layers: [
      {
        key: 'blooms', name: 'Pink in the roses', pigment: 'eosin', kind: 'glaze', amount: 0.7,
        area: 'roses', dye: 'red dye in the roses',
        changed: 'Pink roses now look white.',
        know: 'Samples show eosin mixed with white. An imaging scan found the red strokes left in one area, and books printed from 1928 to 1957 show redder flowers.',
        sure: [
          ['measured', 'Which red: found in paint samples.'],
          ['measured', 'Where, in the close-up: the published map of remaining red.'],
          ['estimate', 'Fainter strokes there, and everywhere else: our guess from the warmer, pinker strokes.'],
          ['estimate', 'How strong it was: our choice.'],
        ],
      },
      {
        key: 'table', name: 'Dye on the table', pigment: 'brazilwood', kind: 'glaze', amount: 0.4,
        area: 'table',
        changed: 'A pink table now looks pale grey.',
        know: 'The edge hidden under the frame is still pink. Lab tests on it found brazilwood.',
        sure: [
          ['measured', 'Which red: brazilwood, by two lab tests.'],
          ['estimate', 'Where: we outlined the pale table by colour.'],
          ['estimate', 'Its shade and strength: our choice. It comes out more lilac than the pink the researchers describe.'],
        ],
      },
    ],
  },
  {
    id: 'mignon',
    title: 'Still Life with Flowers and a Watch',
    artist: 'Abraham Mignon',
    date: 'about 1660 to 1679',
    medium: 'Oil on canvas',
    museum: 'Rijksmuseum, Amsterdam',
    accession: 'SK-A-268',
    credit: 'Rijksmuseum',
    licence: 'Public domain (Public Domain Mark), Rijksmuseum',
    link: 'https://www.rijksmuseum.nl/en/collection/SK-A-268',
    source: 'dekeyser',
    summary: 'The yellow rose looks flat and brown today. It was painted with bright highlights and soft shadows.',
    assume: 'the exact yellow. We know it was bright, not which shade.',
    close: 'Yellow rose',
    layers: [
      {
        key: 'light', name: 'Bright yellow highlights', pigment: 'orpiment', kind: 'paint', colorant: 'orpimentPaint', amount: 0.9,
        area: 'lit petals',
        changed: 'A bright yellow arsenic pigment, orpiment, broke down into colourless and white substances. The brown-yellow paint underneath now shows.',
        know: 'A scan maps arsenic where orpiment was painted. X-ray tests found the substances it turned into.',
        sure: [
          ['measured', 'Which pigment and what it became.'],
          ['measured', 'Where: the published arsenic map, lined up with the photo by us.'],
          ['direction', 'How bright it was: we know it was bright yellow, not the exact shade.'],
        ],
      },
      {
        key: 'shade', name: 'Yellow glaze in the shadows', pigment: 'yellowlake', kind: 'glaze', amount: 1.1,
        area: 'shaded petals', dye: 'yellow glaze in the shadows',
        changed: 'A see-through yellow used for shadows has faded, leaving its chalky base.',
        know: 'A scan maps calcium, the chalk the dye was fixed on. The dye itself is gone, so it cannot be tested.',
        sure: [
          ['estimate', 'That there was a yellow lake at all: the researchers infer it from the chalk and from painting manuals.'],
          ['measured', 'Where the chalk is: the published calcium map.'],
          ['direction', 'Its colour and strength: our choice.'],
        ],
      },
    ],
  },
];

export const LIGHTS = [
  { lux: 50, name: 'Dim gallery', place: 'in a dim gallery', note: '50 lux' },
  { lux: 200, name: 'Bright gallery', place: 'in a bright gallery', note: '200 lux' },
  { lux: 500, name: 'Office', place: 'in an office', note: '500 lux' },
  { lux: 5000, name: 'By a window', place: 'by a window', note: '5,000 lux' },
];
