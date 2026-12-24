"""Make a narrated 1080p walkthrough from the real app.
Requires Python with Playwright, Chromium, imageio-ffmpeg, Pillow, and Piper TTS.
Set PIPER_PYTHON and PIPER_VOICE to a Piper interpreter and en_US-ljspeech-high.onnx.
The output is a video, timed captions and a plain text transcript.
"""
import functools, http.server, json, math, os, pathlib, re, socketserver, subprocess, sys
import tempfile, threading, wave
import imageio_ffmpeg
from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
DOCS = ROOT / 'docs'
HERE = ROOT / 'video'
PIPER_PY = pathlib.Path(os.environ.get('PIPER_PYTHON', sys.executable))
PIPER_VOICE = pathlib.Path(os.environ.get('PIPER_VOICE', HERE / 'voices/en_US-ljspeech-high.onnx')).resolve()
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
FPS = 25


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def serve():
    handler = functools.partial(QuietHandler, directory=str(DOCS))
    httpd = socketserver.ThreadingTCPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, f'http://127.0.0.1:{httpd.server_address[1]}/'


# Narration, short on-screen caption and app action.
SCENES = [
    ("Look at the wall behind Van Gogh's irises. Today it looks white. It used to be pink.",
     "The wall behind Van Gogh’s Irises used to be pink.", "start"),
    ("Drag the line. The museum photograph is on the right. The left is one possible reconstruction.",
     "Drag to compare the estimate with the museum photograph.", "split"),
    ("Conservators found a red dye in the paint. Over time, it faded.",
     "Paint samples preserve evidence of a red dye called eosin.", "fade"),
    ("A map of bromine helps locate that red in the petals. But the published paper does not say how strong it was.",
     "The scan helps locate a dye. Its original strength is uncertain.", "petals"),
    ("The Met's team made a recolouring of its own. Here, you can change the guess, and watch the petals shift.",
     "The strength is our guess. You can change it.", "strength"),
    ("The pink wall has a different kind of evidence. A sample identifies the dye. The area is an estimate.",
     "A wall sample identifies the red. The extent of the pink is estimated.", "wall"),
    ("Now hang the new painting in two rooms. On the left, a dim gallery. On the right, a bright window.",
     "The same new painting in two rooms: 50 lux and 5,000 lux.", "gallery"),
    ("Move the years. By ten years, the model leaves most of the red in the gallery, and almost none by the window.",
     "Middle case after 10 years: 86% left in the dim gallery, under 1% by the window.", "window"),
    ("What if the wall had been painted with a steadier red? Then most of the pink survives, even by the window.",
     "A lightfast red keeps most of its colour. This is a what-if choice.", "pigment"),
    ("In Roses, take the red dye out of the flowers. The colour on the table stays, because it is a different dye.",
     "Roses has separate controls for the flowers and the table.", "roses"),
    ("In this old Dutch still life, chemical changes hid highlights in a yellow rose.",
     "Abraham Mignon   •   Still Life with Flowers and a Watch", "rose"),
    ("The yellow pigment broke down chemically. So the app gives these highlights no light clock.",
     "The model assigns no fading clock to these degraded highlights.", "highlight"),
    ("How good is the model? On eleven acrylic samples, a simple colour blend fit better. So we call this one possible reconstruction.",
     "Mean colour error was 1.71 for the blend and 2.39 for the pigment fade.", "validation"),
    ("We can show the direction of a change without pretending we know the exact colour of a lost brushstroke.",
     "The research supports a direction of change. You can test the estimate.", "return"),
    ("Before It Faded. Explore all three paintings, the sources, and the test results in your browser.",
     "Before It Faded   •   Aarav Nagar   •   AI-assisted build and synthetic voice", "finish"),
]


def ready(p, name):
    p.wait_for_selector(f'body[data-ready="{name}"]', timeout=60000)
    p.evaluate("() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))")


def report(p, selector):
    p.evaluate("""sel => {
        const el=document.querySelector(sel);
        window.scrollTo({top: Math.max(0, scrollY + el.getBoundingClientRect().top - 16), behavior: 'instant'});
    }""", selector)


# 'close' shows only the painting. Otherwise the whole page is filmed.
VIEW = {'close': False}


def set_value(p, selector, value):
    p.locator(selector).evaluate("(el, v) => { el.value = v; el.dispatchEvent(new Event('input', {bubbles: true})); }", value)


def picture(p, path):
    if VIEW['close']:
        box = p.locator('#frame').bounding_box()
        high = box['height'] + 28
        wide = max(high * 2, box['width'] + 28)
        left = max(0, min(1440 - wide, box['x'] + box['width'] / 2 - wide / 2))
        p.screenshot(path=path, animations='disabled', clip={'x': left, 'y': max(0, box['y'] - 14), 'width': wide, 'height': wide / 2})
    else:
        p.screenshot(path=path, animations='disabled')
    with Image.open(path) as im:
        im.convert('RGB').resize((1920, 960), Image.LANCZOS).save(path)


def scene(p, key):
    if key == 'start':
        ready(p, 'irises')
        VIEW['close'] = True
        set_value(p, '#split', 0)
        yield 50
        yield from track(p, '#split', 0, 55, 34)
    elif key == 'split':
        yield from track(p, '#split', 55, 88, 18)
        yield from track(p, '#split', 88, 20, 26)
        yield from track(p, '#split', 20, 55, 16)
    elif key == 'fade':
        yield from track(p, '#faded', 0, 100, 21)
        yield 7
        yield from track(p, '#faded', 100, 0, 21)
    elif key == 'petals':
        VIEW['close'] = False
        p.locator('#closeUp').click()
        ready(p, 'irises-close')
        report(p, '#layers .layer')
    elif key == 'strength':
        yield from track(p, '#strength0', 100, 40, 9)
        yield from track(p, '#strength0', 40, 160, 18)
        yield 13
        yield from track(p, '#strength0', 160, 100, 9)
    elif key == 'wall':
        p.locator('#closeUp').click()
        ready(p, 'irises')
        report(p, '#layers .layer:nth-child(2)')
        p.locator('#on1').uncheck()
        yield 40
        p.locator('#on1').check()
    elif key == 'roses':
        p.locator('#modeHistory').click()
        p.locator('#paintings button').nth(1).click()
        ready(p, 'roses')
        report(p, '#layers .layer')
        yield 42
        p.locator('#on0').uncheck()
        yield 55
        p.locator('#on0').check()
    elif key == 'gallery':
        VIEW['close'] = False
        p.locator('#modeLight').click()
        p.evaluate("window.scrollTo({top:0,behavior:'instant'})")
    elif key == 'window':
        yield from track(p, '#years', 0, 10, 10)
        yield 70
        VIEW['close'] = True
    elif key == 'pigment':
        report(p, '#layers .layer:nth-child(2)')
        VIEW['close'] = False
        yield 45
        p.locator('#pigment1').select_option('steadyRed')
        yield 45
        VIEW['close'] = True
    elif key == 'rose':
        p.locator('#modeHistory').click()
        p.locator('#paintings button').nth(2).click()
        ready(p, 'mignon-close')
        report(p, '#label')
        VIEW['close'] = True
        yield from track(p, '#split', 55, 82, 16)
    elif key == 'highlight':
        VIEW['close'] = False
        report(p, '#layers .layer')
        p.locator('#on0').uncheck()
        yield 42
        p.locator('#on0').check()
        yield from track(p, '#split', 82, 50, 17)
    elif key == 'validation':
        jump(p, '#method', 8)
    elif key == 'return':
        p.locator('#paintings button').first.click()
        ready(p, 'irises')
        p.evaluate("window.scrollTo({top:0,behavior:'instant'})")
        VIEW['close'] = True
        yield from track(p, '#split', 50, 12, 17)
        yield from track(p, '#split', 12, 64, 22)
    elif key == 'finish':
        yield from track(p, '#split', 64, 50, 12)
    yield 1


def synth_audio(tmp: pathlib.Path):
    script = tmp / 'run_piper.py'
    lines_json = tmp / 'lines.json'
    dur_json = tmp / 'durations.json'
    lines_json.write_text(json.dumps([c for c, _, _ in SCENES]), encoding='utf-8')
    script.write_text(
        "import json, pathlib, wave\n"
        "from piper import PiperVoice\n"
        f"voice = PiperVoice.load(r'{PIPER_VOICE}')\n"
        f"lines = json.loads(pathlib.Path(r'{lines_json}').read_text(encoding='utf-8'))\n"
        "out = []\n"
        "for i, text in enumerate(lines):\n"
        f"    p = pathlib.Path(r'{tmp}') / f'line_{{i}}.wav'\n"
        "    with wave.open(str(p), 'wb') as f:\n"
        "        voice.synthesize_wav(text, f)\n"
        "    with wave.open(str(p), 'rb') as f:\n"
        "        out.append({'file': str(p), 'seconds': f.getnframes() / f.getframerate()})\n"
        f"pathlib.Path(r'{dur_json}').write_text(json.dumps(out), encoding='utf-8')\n",
        encoding='utf-8',
    )
    subprocess.run([str(PIPER_PY), str(script)], check=True, env={**os.environ, "PYTHONUTF8": "1"})
    return json.loads(dur_json.read_text(encoding='utf-8'))


def stamp(sec: float) -> str:
    ms = max(0, round(sec * 1000))
    return f'{ms // 3600000:02}:{(ms // 60000) % 60:02}:{(ms // 1000) % 60:02},{ms % 1000:03}'


def prepare_sound(tmp):
    spoken = synth_audio(tmp)
    lengths, captions, words, t = [], [], [], 0
    with wave.open(str(tmp / 'track.wav'), 'wb') as out:
        for i, (said, label, _) in enumerate(SCENES):
            with wave.open(spoken[i]['file'], 'rb') as line:
                sr = line.getframerate()
                assert line.getsampwidth() == 2 and line.getnchannels() == 1
                if i == 0:
                    out.setparams(line.getparams())
                n = math.ceil((spoken[i]['seconds'] + (1.35 if i == len(SCENES)-1 else 0.6)) * FPS)
                before = int(sr * 0.16)
                after = int(sr * n / FPS) - line.getnframes() - before
                out.writeframes(b'\0\0' * before + line.readframes(line.getnframes()) + b'\0\0' * after)
                lengths.append(n)
                captions.append(f'{i+1}\n{stamp(t)} --> {stamp(t+n/FPS-.04)}\n{label}\n')
                # The captions file holds the spoken words, a sentence at a time.
                parts = re.findall(r'[^.?!]+[.?!]+', said)
                at, each = t + 0.16, spoken[i]['seconds'] / len(said)
                for part in parts:
                    words.append(f'{len(words)+1}\n{stamp(at)} --> {stamp(at + len(part)*each)}\n{part.strip()}\n')
                    at += len(part) * each
                t += n / FPS
    (tmp / 'labels.srt').write_text('\n'.join(captions), encoding='utf-8')
    (tmp / 'spoken.srt').write_text('\n'.join(words), encoding='utf-8')
    return lengths


def track(page, selector, start, end, count=20):
    for i in range(1, count + 1):
        v = round(start + (end-start) * (1 - math.cos(math.pi*i/count)) / 2)
        page.locator(selector).evaluate("""(el,v) => {
            el.value = v; el.dispatchEvent(new Event('input',{bubbles:true}));
        }""", v)
        yield 2


def jump(page, selector, margin=10):
    page.locator(selector).first.evaluate("""(el,m) => {
        window.scrollTo({top: window.scrollY+el.getBoundingClientRect().top-m, behavior: 'instant'});
    }""", margin)


def capture(tmp, lengths):
    httpd, url = serve()
    frames = []
    try:
        with sync_playwright() as p:
            exe = pathlib.Path(os.environ.get('LOCALAPPDATA', '')) / 'ms-playwright/chromium-1255/chrome-win64/chrome.exe'
            browser = p.chromium.launch(executable_path=str(exe) if exe.exists() else None, args=['--enable-unsafe-swiftshader'])
            page = browser.new_page(viewport={'width': 1440, 'height': 720}, device_scale_factor=2, reduced_motion='reduce')
            errors = []
            page.on('pageerror', lambda e: errors.append(str(e)))
            page.goto(url, wait_until='networkidle', timeout=90000)
            page.evaluate('document.fonts.ready')
            for i, ((_, _, key), n) in enumerate(zip(SCENES, lengths)):
                print(f'[{i+1}/{len(SCENES)}] {key} {n/FPS:.2f}s', flush=True)
                remaining = n
                for hold in scene(page, key):
                    name = f'view-{len(frames):04}.png'
                    picture(page, str(tmp / name))
                    frames.append([name, hold])
                    remaining -= hold
                assert remaining >= 0, f'{key} exceeds narration by {-remaining/FPS:.2f}s'
                frames[-1][1] += remaining
            assert not errors, errors
            browser.close()
    finally:
        httpd.shutdown()
        httpd.server_close()
    lines = ['ffconcat version 1.0']
    for name, ticks in frames:
        lines += [f"file '{name}'", f'duration {ticks/FPS:.3f}']
    lines.append(f"file '{frames[-1][0]}'")
    (tmp / 'shots.ffconcat').write_text('\n'.join(lines)+'\n', encoding='ascii')


def main():
    assert PIPER_VOICE.is_file(), 'Set PIPER_VOICE to a Piper model'
    with tempfile.TemporaryDirectory(prefix='walkthrough_') as directory:
        tmp = pathlib.Path(directory)
        lengths = prepare_sound(tmp)
        capture(tmp, lengths)
        style = ('FontName=Segoe UI,Fontsize=11.4,PrimaryColour=&H00FFFFFF,Bold=1,'
                 'Outline=0,Shadow=0,Alignment=2,MarginV=10,MarginL=8,MarginR=8')
        vf = (f"fps={FPS},scale=1920:960:flags=lanczos,pad=1920:1080:0:0:color=0x121920,"
              f"subtitles=labels.srt:force_style='{style}',format=yuv420p")
        subprocess.run([FFMPEG, '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', 'shots.ffconcat',
                        '-i', 'track.wav', '-vf', vf, '-af', 'loudnorm=I=-16:TP=-1.8:LRA=9', '-ar', '48000',
                        '-c:v', 'libx264', '-crf', '16', '-preset', 'veryfast', '-threads', '5', '-c:a', 'aac',
                        '-b:a', '160k', '-movflags', '+faststart', '-t', f'{sum(lengths)/FPS:.3f}',
                        str(HERE / 'demo.mp4')], cwd=tmp, check=True)
        (HERE / 'captions.srt').write_bytes((tmp / 'spoken.srt').read_bytes())
        (HERE / 'transcript.txt').write_text('\n\n'.join(s[0] for s in SCENES)+'\n', encoding='utf-8')
        print(f'Created {HERE / "demo.mp4"} ({sum(lengths)/FPS:.2f} seconds).')


if __name__ == '__main__':
    main()
