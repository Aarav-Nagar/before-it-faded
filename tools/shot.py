"""Screenshots of the local site for looking at: python tools/shot.py OUTDIR"""
import functools, http.server, pathlib, sys, threading
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]


def serve(directory=ROOT / 'docs'):
    class Quiet(http.server.SimpleHTTPRequestHandler):
        extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript'}

        def log_message(self, *args):
            pass

    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(directory)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, f'http://127.0.0.1:{server.server_port}/'


if __name__ == '__main__':
    out = pathlib.Path(sys.argv[1]).resolve()
    out.mkdir(parents=True, exist_ok=True)
    server, url = serve()
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for name, size in (('desk', (1440, 900)), ('phone', (375, 740))):
            page = browser.new_page(viewport={'width': size[0], 'height': size[1]})
            page.on('console', lambda m: print('console:', m.type, m.text))
            page.on('pageerror', lambda e: print('pageerror:', e))
            for hash_ in ('irises', 'roses', 'mignon'):
                page.goto(url + '#' + hash_)
                page.reload()
                page.wait_for_selector(f'body[data-ready^="{hash_}"]', timeout=20000)
                page.wait_for_timeout(500)
                page.screenshot(path=out / f'{name}-{hash_}.png')
            page.click('#modeLight')
            page.wait_for_timeout(600)
            page.screenshot(path=out / f'{name}-light.png', full_page=name == 'phone')
            print(name, page.evaluate('[window.beforeItFaded.renderer, document.documentElement.scrollWidth]'))
            page.close()
        browser.close()
    server.shutdown()
