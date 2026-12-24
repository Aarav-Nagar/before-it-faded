"""Download the museum images and published element maps, line the maps up with the photos,
and write the pictures and pixel masks the app uses.

    python tools/build_images.py          (needs numpy, pillow and pdftotext's pdfimages)

Downloads are kept in cache/ (not committed). Outputs go to docs/img/ and docs/data/views.json.
Mask PNGs hold one layer per colour channel: red = first layer, green = second.
"""
import json, pathlib, shutil, subprocess, urllib.request

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = pathlib.Path(__file__).resolve().parents[1]
CACHE, IMG = ROOT / 'cache', ROOT / 'docs' / 'img'
Image.MAX_IMAGE_PIXELS = None

SOURCES = {
    'met436528.jpg': 'https://images.metmuseum.org/CRDImages/ep/original/DP346474.jpg',
    'met436534.jpg': 'https://images.metmuseum.org/CRDImages/ep/original/DP346475.jpg',
    'rijks-SK-A-268.jpg': 'https://iiif.micr.io/ssuFP/full/max/0/default.jpg',
    'centeno.pdf': 'https://link.springer.com/content/pdf/10.1186/s40494-017-0131-8.pdf',
    'sciadv.abn6344-f2.jpg': 'https://pmc-oa-opendata.s3.amazonaws.com/PMC9176749.1/sciadv.abn6344-f2.jpg',
}


def fetch():
    CACHE.mkdir(exist_ok=True)
    for name, url in SOURCES.items():
        path = CACHE / name
        if not path.exists():
            import http.cookiejar
            opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
            opener.addheaders = [('User-Agent', 'before-it-faded/1.0')]
            path.write_bytes(opener.open(url, timeout=120).read())
    if not (CACHE / 'cen-027.png').exists():
        subprocess.run([shutil.which('pdfimages'), '-png', 'centeno.pdf', 'cen'], cwd=CACHE, check=True)


def arr(img):
    return np.asarray(img, dtype=np.float32) / 255


def gray(img):
    return arr(img.convert('L'))


def ncc_search(image, template):
    """Best position of template inside image by normalised cross-correlation."""
    H, W = image.shape
    h, w = template.shape
    if h > H or w > W:
        return -1, 0, 0
    t = template - template.mean()
    size = (H + h, W + w)
    f = np.fft.rfft2(image, size)
    num = np.fft.irfft2(f * np.conj(np.fft.rfft2(t, size)), size)[:H - h + 1, :W - w + 1]

    def window_sum(a):
        c = np.zeros((H + 1, W + 1))
        c[1:, 1:] = a.cumsum(0).cumsum(1)
        return c[h:, w:] - c[:-h, w:] - c[h:, :-w] + c[:-h, :-w]

    var = window_sum(image.astype(np.float64) ** 2) - window_sum(image.astype(np.float64)) ** 2 / (h * w)
    score = num / np.sqrt(np.maximum(var, 1e-6) * (t ** 2).sum())
    y, x = np.unravel_index(np.argmax(score), score.shape)
    return float(score[y, x]), int(x), int(y)


def locate(feature, template_img, widths, aspects):
    """Search scale and position. Returns score and the box in feature-image pixels."""
    best = (-2,)
    for w in widths:
        for a in aspects:
            h = int(round(w * template_img.height / template_img.width * a))
            score, x, y = ncc_search(feature, gray(template_img.resize((int(w), h), Image.LANCZOS)))
            if score > best[0]:
                best = (score, x, y, int(w), h)
    return best


def place(map_img, box, size):
    """Put map_img over box (x, y, w, h in small-image pixels scaled to size) on a black canvas."""
    canvas = Image.new('L', size, 0)
    x, y, w, h = [int(round(v)) for v in box]
    canvas.paste(map_img.convert('L').resize((w, h), Image.BICUBIC), (x, y))
    return canvas


def smoothstep(v, lo, hi):
    t = np.clip((v - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def lab_of(img):
    return np.asarray(img.convert('LAB'), dtype=np.float32) * [100 / 255, 1, 1] - [0, 0, 0]


def hsv_of(img):
    return arr(img.convert('HSV'))


def to_mask(layers, size):
    channels = [Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)) for a in layers]
    channels += [Image.new('L', size, 0)] * (3 - len(channels))
    return Image.merge('RGB', channels)


def blur(a, r):
    return arr(Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)))


def polygon(size, points):
    m = Image.new('L', size, 0)
    W, H = size
    ImageDraw.Draw(m).polygon([(x * W, y * H) for x, y in points], fill=255)
    return arr(m)


# ---------- The three paintings ----------

def irises():
    photo = Image.open(CACHE / 'met436528.jpg').convert('RGB')
    photo.thumbnail((1600, 1600), Image.LANCZOS)
    W, H = photo.size
    fig = Image.open(CACHE / 'cen-023.png')
    lead = fig.crop((806, 0, 1590, 637))     # panel b, lead: the pale background is bright
    bromine = fig.crop((415, 1314, 1199, 1951))  # panel e, bromine: where eosin was put
    hsv = hsv_of(photo)
    background_like = blur(smoothstep(hsv[..., 2], .6, .75) * (1 - smoothstep(hsv[..., 1], .1, .2)), 2)
    small_w = 400
    feature = background_like
    feature = gray(Image.fromarray((feature * 255).astype(np.uint8)).resize((small_w, int(small_w * H / W))))
    # The panel has a thin black margin; trim it for matching, then undo the trim.
    trim = (14, 12, 770, 625)
    score, x, y, w, h = locate(np.pad(feature, 20, mode='edge'), lead.crop(trim),
                               range(372, 421, 2), [.97, .985, 1, 1.015, 1.03])
    scale = W / small_w
    sx, sy = w * scale / (trim[2] - trim[0]), h * scale / (trim[3] - trim[1])
    box = ((x - 20) * scale - trim[0] * sx, (y - 20) * scale - trim[1] * sy, lead.width * sx, lead.height * sy)
    br = gray(place(bromine, box, (W, H)))
    print('irises map match', round(score, 2))

    hue, sat, val = hsv[..., 0] * 360, hsv[..., 1], hsv[..., 2]
    table = smoothstep(np.arange(H)[:, None] / H + 0 * hue, .845, .855)
    flower = smoothstep(hue, 180, 200) * (1 - smoothstep(hue, 260, 280)) * smoothstep(sat, .18, .32)
    br_weight = np.clip((blur(br, 1.2) - .06) / np.percentile(br, 99), 0, 1) ** .6
    petals = br_weight * blur(flower, 1) * (1 - table)
    background = blur(background_like, 1.5) * (1 - table) * (1 - blur(flower, 2))
    background *= polygon((W, H), [(0, 0), (1, 0), (1, .85), (0, .85)])
    # The white jug is not background: draw around it.
    jug = polygon((W, H), [(.368, .62), (.395, .655), (.40, .72), (.46, .695), (.53, .69), (.515, .75), (.55, .83),
                           (.55, .93), (.51, .985), (.43, .985), (.39, .93), (.39, .83), (.40, .76), (.358, .70),
                           (.355, .64)])
    background *= 1 - blur(jug, 2)
    return photo, [petals, background], {'matchScore': round(score, 3)}, (.20, .04, .68, .60)


def roses():
    photo = Image.open(CACHE / 'met436534.jpg').convert('RGB')
    photo.thumbnail((1600, 1600), Image.LANCZOS)
    W, H = photo.size
    fig = Image.open(CACHE / 'cen-027.png').convert('RGB')
    detail = fig.crop((5, 2, 707, 774))   # colour photo of the mapped area
    red_map = fig.crop((726, 2, 1429, 774))  # panel a: where red paint was detected
    small = photo.resize((500, int(500 * H / W)), Image.LANCZOS)
    score, x, y, w, h = locate(gray(small), detail, range(90, 301, 3), [.98, 1, 1.02])
    scale = W / 500
    box = (x * scale, y * scale, w * scale, h * scale)
    red = gray(red_map)
    # Remove the panel letter before placing.
    red[:90, :90] = 0
    measured = gray(place(Image.fromarray((red * 255).astype(np.uint8)), box, (W, H)))
    measured = np.clip(blur(measured, 1.5) * 1.6, 0, 1)
    print('roses map match', round(score, 2), [round(v) for v in box])
    inside = polygon((W, H), [(box[0] / W, box[1] / H), ((box[0] + box[2]) / W, box[1] / H),
                              ((box[0] + box[2]) / W, (box[1] + box[3]) / H), (box[0] / W, (box[1] + box[3]) / H)])

    lab = np.asarray(photo.convert('LAB'))
    L = lab[..., 0].astype(np.float32) * 100 / 255
    a = lab[..., 1].astype(np.int8).astype(np.float32)
    hsv = hsv_of(photo)
    sat = hsv[..., 1]
    bloom = smoothstep(L, 58, 70) * (1 - smoothstep(sat, .22, .32)) * smoothstep(a, -6, -2)
    bloom *= 1 - smoothstep(np.arange(H)[:, None] / H + 0 * L, .78, .80)
    # Outside the mapped area: our estimate, strongest in the warmer, pinker strokes.
    estimate = bloom * (.45 + .55 * smoothstep(a, -2, 6))
    estimate = blur(estimate, 1.5)
    blooms = np.where(inside > .5, np.maximum(measured * blur(bloom, 3).clip(0, 1) ** .3, estimate * .6), estimate * .8)

    tabletop = polygon((W, H), [(0, .884), (.30, .888), (.60, .892), (1, .896), (1, 1), (0, 1)])
    tabletop *= blur((1 - smoothstep(sat, .14, .24)) * smoothstep(L, 50, 62), 1.5)
    return photo, [blooms, tabletop], {'matchScore': round(score, 3), 'mappedBox': [round(box[0] / W, 3),
            round(box[1] / H, 3), round(box[2] / W, 3), round(box[3] / H, 3)]}, (
        box[0] / W, box[1] / H, box[2] / W, box[3] / H)


def mignon():
    full = Image.open(CACHE / 'rijks-SK-A-268.jpg').convert('RGB')
    FW, FH = full.size
    # Area around the yellow rose, as fractions of the whole painting.
    area = (.245, .415, .215, .145)
    crop = full.crop((int(area[0] * FW), int(area[1] * FH),
                      int((area[0] + area[2]) * FW), int((area[1] + area[3]) * FH)))
    CW, CH = crop.size
    fig = Image.open(CACHE / 'sciadv.abn6344-f2.jpg').convert('L')
    arsenic, calcium, iron = fig.crop((2, 2, 247, 201)), fig.crop((252, 2, 499, 201)), fig.crop((502, 2, 749, 201))

    lab = np.asarray(crop.convert('LAB'))
    a, b = lab[..., 1].astype(np.int8).astype(np.float32), lab[..., 2].astype(np.int8).astype(np.float32)
    L = lab[..., 0].astype(np.float32) * 100 / 255
    ochre = smoothstep(b, 25, 40) * (1 - smoothstep(a, 18, 28)) * smoothstep(L, 30, 42)
    small_w = 360
    feature = gray(Image.fromarray((ochre * 255).astype(np.uint8)).resize((small_w, int(small_w * CH / CW))))
    score, x, y, w, h = locate(np.pad(feature, 60), iron, range(180, 441, 4), [.94, .97, 1, 1.03, 1.06])
    scale = CW / small_w
    box = ((x - 60) * scale, (y - 60) * scale, w * scale, h * scale)
    print('mignon map match', round(score, 2))

    rose = blur(ochre, 2)
    # Keep only the one rose: a hand-drawn outline around it, in crop fractions from the map box.
    bx, by, bw, bh = box[0] / CW, box[1] / CH, box[2] / CW, box[3] / CH
    outline = [(.04, .50), (.12, .30), (.28, .24), (.40, .12), (.60, .10), (.72, .18), (.92, .25), (.95, .50),
               (.88, .62), (.90, .80), (.70, .93), (.52, .90), (.34, .95), (.18, .80), (.06, .72)]
    inside = blur(polygon((CW, CH), [(bx + u * bw, by + v * bh) for u, v in outline]), 3)
    rose = np.clip(blur(smoothstep(rose, .2, .6), 2) * inside * 1.2, 0, 1)

    def element(panel):
        m = np.asarray(panel, dtype=np.float32)
        m[:34, :70] = 0  # panel letters
        # Paint over the red arrow by blending the rows above and below it.
        t = np.linspace(0, 1, 22)[:, None]
        m[52:74, 145:235] = (1 - t) * m[51, 145:235] + t * m[74, 145:235]
        m = gray(place(Image.fromarray(m.astype(np.uint8)), box, (CW, CH)))
        inside_values = m[rose > .5]
        lo, hi = np.percentile(inside_values, [15, 97])
        return smoothstep(m, lo, hi)

    highlights = element(arsenic) * rose
    shadows = element(calcium) * rose * (1 - .6 * highlights)

    whole = full.copy()
    whole.thumbnail((1700, 1700), Image.LANCZOS)
    W, H = whole.size

    def onto_whole(m):
        canvas = Image.new('L', (W, H), 0)
        piece = Image.fromarray((m * 255).astype(np.uint8)).resize((round(area[2] * W), round(area[3] * H)))
        canvas.paste(piece, (round(area[0] * W), round(area[1] * H)))
        return arr(canvas)

    close = crop.copy()
    close.thumbnail((1500, 1500), Image.LANCZOS)
    close_layers = [arr(Image.fromarray((m * 255).astype(np.uint8)).resize(close.size))
                    for m in (highlights, shadows)]
    return (whole, [onto_whole(highlights), onto_whole(shadows)], {'matchScore': round(score, 3)},
            (close, close_layers, area))


def save(name, photo, layers):
    photo.save(IMG / f'{name}.jpg', quality=86, optimize=True, progressive=True)
    small = photo.copy()
    small.thumbnail((480, 480))
    small.save(IMG / f'{name}-small.jpg', quality=60, optimize=True, progressive=True)  # shown while the rest loads
    # Lossless on purpose: the numbers in the mask are data, not a picture.
    to_mask(layers, photo.size).save(IMG / f'{name}-mask.webp', lossless=True, quality=100, method=6, exact=True)
    return {'image': f'img/{name}.jpg', 'small': f'img/{name}-small.jpg', 'mask': f'img/{name}-mask.webp', 'width': photo.width, 'height': photo.height}


def main():
    fetch()
    IMG.mkdir(parents=True, exist_ok=True)
    views = {}
    for name, build in (('irises', irises), ('roses', roses)):
        photo, layers, info, detail = build()
        # Close-up from the full museum file, with the same masks.
        full = Image.open(CACHE / ('met436528.jpg' if name == 'irises' else 'met436534.jpg')).convert('RGB')
        x, y, w, h = detail
        close = full.crop((int(x * full.width), int(y * full.height),
                           int((x + w) * full.width), int((y + h) * full.height)))
        close.thumbnail((1500, 1500), Image.LANCZOS)
        W, H = photo.size
        close_layers = [arr(Image.fromarray((np.clip(m, 0, 1) * 255).astype(np.uint8))
                            .crop((int(x * W), int(y * H), int((x + w) * W), int((y + h) * H)))
                            .resize(close.size, Image.BICUBIC)) for m in layers]
        views[name] = {'whole': save(name, photo, layers), 'close': save(name + '-close', close, close_layers), **info}
    whole, layers, info, (close, close_layers, area) = mignon()
    views['mignon'] = {'whole': save('mignon', whole, layers), 'close': save('mignon-close', close, close_layers), **info}
    (ROOT / 'docs' / 'data' / 'views.json').write_text(json.dumps(views, indent=1), encoding='utf-8')
    # A check sheet: each photo with its masks painted on, for the builder to look at.
    sheet = []
    for name in ('irises', 'roses', 'mignon-close'):
        photo = arr(Image.open(IMG / f'{name}.jpg'))
        mask = arr(Image.open(IMG / f'{name}-mask.webp'))
        shown = photo * .45
        shown += mask[..., :1] * np.array([1, 0, .8]) * .9 + mask[..., 1:2] * np.array([.1, .9, 0]) * .9
        im = Image.fromarray((np.clip(shown, 0, 1) * 255).astype(np.uint8))
        im.thumbnail((900, 900))
        sheet.append(im)
    canvas = Image.new('RGB', (sum(i.width for i in sheet), max(i.height for i in sheet)), 'white')
    x = 0
    for im in sheet:
        canvas.paste(im, (x, 0))
        x += im.width
    canvas.save(CACHE / 'check-masks.png')


if __name__ == '__main__':
    main()
