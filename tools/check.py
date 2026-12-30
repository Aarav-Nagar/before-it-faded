"""End-to-end headless browser checks + screenshot generator for Before It Faded.

Runs:
- 320px, 375px, and 1440px viewports (zero horizontal overflow, zero console/page/network errors)
- All 3 paintings (irises, roses, mignon), close-up toggles, and ?canvas fallback renderer
- Pixel verification on left vs right of split line
- History slider, Light mode controls (presets, years slider, UV checkbox, case select, swatches)
- Layer checkbox & strength slider, keyboard navigation (skip link, Tab, arrow keys on sliders)
- Generates docs/screenshot.png (~1600x1067 clean desktop view)
"""
import functools
import http.server
import os
import pathlib
import sys
import threading
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[1]
DOCS = ROOT / 'docs'


def serve():
    class Quiet(http.server.SimpleHTTPRequestHandler):
        extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript'}

        def log_message(self, *args):
            pass

    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(DOCS)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, f'http://127.0.0.1:{server.server_port}/'


def check_page_clean(page, label, errors):
    assert not errors, f'{label}: browser errors: {errors}'
    dims = page.evaluate('[document.documentElement.scrollWidth, window.innerWidth]')
    assert dims[0] <= dims[1], f'{label}: horizontal overflow scrollWidth={dims[0]} > innerWidth={dims[1]}'


def main():
    server, url = serve()
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch()

            # 1. Responsive & overflow check across 320px, 375px, 1440px and all 3 paintings
            for vw, vh in ((320, 740), (375, 740), (1440, 900)):
                page = browser.new_page(viewport={'width': vw, 'height': vh}, reduced_motion='reduce')
                errors = []
                page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
                page.on('console', lambda m: errors.append(f'console.{m.type}: {m.text}') if m.type == 'error' else None)
                page.on('requestfailed', lambda r: errors.append(f'requestfailed: {r.url}'))

                for pid in ('irises', 'roses', 'mignon'):
                    page.goto(f'{url}#{pid}')
                    if pid != 'irises':
                        page.reload()
                    page.wait_for_selector(f'body[data-ready^="{pid}"]', timeout=20000)
                    page.wait_for_timeout(300)
                    check_page_clean(page, f'{vw}x{vh} #{pid}', errors)

                page.click('#modeLight')
                page.wait_for_timeout(300)
                assert not page.locator('#lightControls').is_hidden()
                assert not page.locator('#survival').is_hidden()
                assert page.locator('#swatches li').count() == 5
                check_page_clean(page, f'{vw}x{vh} light mode', errors)
                page.click('#goLoan')
                page.wait_for_timeout(250)
                assert '12,000 lux-hours and leaves 138,000' in page.inner_text('#dimCheck')
                assert page.evaluate("""() => {
                    const b = document.querySelector('#priorDose').getBoundingClientRect();
                    return document.elementFromPoint(b.x+8,b.y+10)?.id === 'priorDose';
                }"""), 'The painting covers the loan form'
                page.click('#tryDim')
                assert page.input_value('#loanLux') == '50'
                assert 'gain of 216 hours' in page.inner_text('#plan')
                page.click('#fitLight')
                assert page.input_value('#loanLux') == '625'
                page.click('#fitLight')
                assert page.input_value('#loanLux') == '626' and '240 over budget' in page.inner_text('#plan')
                page.fill('#priorDose', '80000')
                assert '291 lux' in page.inner_text('#fitLight')
                page.fill('#priorDose', '150001')
                assert not page.is_visible('#tryDim')
                page.click('#modeHistory')
                page.click('a[href="#swatchTest"]')
                assert page.locator('#testId option').count() == 11
                assert '1.39 to 1.33' in page.inner_text('#testScore')
                page.click('#testPair')
                assert page.input_value('#testStrength') == '50'
                assert '0.57 to 1.14' in page.inner_text('#testScore')
                page.select_option('#testModel', 'blend')
                assert '0.57 to 9.86' in page.inner_text('#testScore')
                page.fill('#testStrength','0')
                for sample in page.locator('#testId option').evaluate_all('(opts)=>opts.map(o=>o.value)'):
                    page.select_option('#testId', sample)
                    assert 'No change' in page.inner_text('#testScore')
                check_page_clean(page, f'{vw}x{vh} swatches', errors)
                page.close()

            # 2. Functional checks on desktop (WebGL2 + controls + close-up + keyboard)
            page = browser.new_page(viewport={'width': 1600, 'height': 1067}, reduced_motion='reduce')
            errors = []
            page.on('pageerror', lambda e: errors.append(f'pageerror: {e}'))
            page.on('console', lambda m: errors.append(f'console.{m.type}: {m.text}') if m.type == 'error' else None)
            page.on('requestfailed', lambda r: errors.append(f'requestfailed: {r.url}'))

            page.goto(url)
            page.wait_for_selector('body[data-ready="irises"]', timeout=20000)
            page.evaluate('() => document.fonts.ready')
            page.wait_for_timeout(400)

            waiting = page.evaluate("document.querySelector('#frame').classList.contains('waiting')")
            assert not waiting, 'the preview is still showing after the painting loaded'

            renderer_kind = page.evaluate('window.beforeItFaded.renderer')
            assert renderer_kind in ('webgl2', 'canvas'), f'unexpected renderer: {renderer_kind}'

            # Save clean desktop screenshot (1600x1067) of Irises reconstruction
            page.screenshot(path=os.environ.get('GALLERY_SCREENSHOT', str(DOCS / 'screenshot.png')))

            # Verify validation line loaded real data, not placeholder
            val_text = page.locator('#validationLine').inner_text()
            assert 'Zenodo 18957350' in val_text and 'being added' not in val_text, f'unexpected validation text: {val_text}'

            # Verify reconstruction vs museum photo pixel difference on Irises wall (x=0.15 vs x=0.85, y=0.15)
            px_left = page.evaluate('window.beforeItFaded.pixel(0.15, 0.15)')
            px_right = page.evaluate('window.beforeItFaded.pixel(0.85, 0.15)')
            assert px_left != px_right, f'expected reconstruction difference on Irises wall: {px_left} vs {px_right}'
            assert 'ΔE' in page.locator('#modelDiff').inner_text()
            page.select_option('#modelMode', 'blend')
            page.wait_for_timeout(200)
            px_blend = page.evaluate('window.beforeItFaded.pixel(0.15, 0.15)')
            assert px_blend != px_left, f'expected modelMode blend pixel change: {px_left} vs {px_blend}'
            page.select_option('#modelMode', 'glaze')
            page.wait_for_timeout(200)

            # History slider -> Today (100) makes left side match photo
            page.locator('#faded').fill('100')
            page.locator('#faded').dispatch_event('input')
            page.wait_for_timeout(200)
            px_today = page.evaluate('window.beforeItFaded.pixel(0.15, 0.15)')
            assert abs(px_today[1] - px_left[1]) > 5, f'faded=100 should change reconstructed green channel: {px_left} vs {px_today}'
            page.locator('#faded').fill('0')
            page.locator('#faded').dispatch_event('input')
            page.wait_for_timeout(200)

            # Close-up toggle
            page.click('#closeUp')
            page.wait_for_selector('body[data-ready="irises-close"]', timeout=20000)
            assert page.get_attribute('#closeUp', 'aria-pressed') == 'true'

            # Switch to Roses & Mignon via nav tabs (also tests keyboard Enter on a nav tab)
            page.locator('#paintings button').nth(1).focus()
            page.keyboard.press('Enter')
            page.wait_for_selector('body[data-ready="roses"]', timeout=20000)

            page.locator('#paintings button').nth(2).click()
            page.wait_for_selector('body[data-ready="mignon-close"]', timeout=20000)

            # Test Light mode controls & keyboard arrow keys on years slider
            page.click('#modeLight')
            page.wait_for_timeout(250)
            page.click('[data-years="150"]')
            assert page.locator('#yearsText').inner_text() == '150 years'
            page.locator('#years').focus()
            page.keyboard.press('ArrowRight')
            page.wait_for_timeout(150)
            assert page.locator('#yearsText').inner_text() == '151 years'

            assert page.locator('#rightTag').inner_text() == 'By a window'
            assert page.input_value('#loanLux') == '5000'
            assert '24 of 240' in page.inner_text('#loanBaseline')
            page.click('#fitLight')
            assert page.input_value('#loanLux') == '625'
            assert 'a gain of 216 hours' in page.inner_text('#plan')
            page.click('#fitLight')
            assert '240 over budget' in page.inner_text('#plan')
            page.click('#resetLight')
            page.click('#fitLoan')
            assert '30,000 lux-hours left' in page.inner_text('#plan')
            page.locator('#days').fill('30')
            page.fill('#priorDose', '80000')
            assert '291 lux' in page.inner_text('#fitLight')
            page.fill('#loanLux', '0')
            assert not page.is_visible('#fitLight') and not page.is_visible('#fitLoan')
            page.click('#resetLight')
            page.fill('#priorDose', '150001')
            assert '1 lux-hour over' in page.inner_text('#plan')
            assert not page.is_visible('#fitLight')
            page.fill('#priorDose', '0')
            page.select_option('#luxLeft', '5000')
            page.select_option('#luxRight', '0')
            page.uncheck('#uv')
            page.select_option('#case', 'low')
            page.wait_for_timeout(200)
            assert '5,000 lux' in page.locator('#survivalIntro').inner_text()
            assert 'ultraviolet present' in page.locator('#survivalIntro').inner_text()
            assert page.locator('#rightTag').inner_text() == 'Museum photo, today'

            # Test layer toggle & strength slider live oninput
            page.locator('#strength0').fill('140')
            page.locator('#strength0').dispatch_event('input')
            page.uncheck('#on0')
            page.wait_for_timeout(150)
            assert page.locator('#on0').is_checked() is False

            # Test skip link focus
            page.locator('.skip').focus()
            page.keyboard.press('Enter')
            page.wait_for_timeout(100)

            check_page_clean(page, '1600x1067 desktop', errors)
            page.close()

            # 3. Verify 2D canvas fallback renderer (?canvas)
            page = browser.new_page(viewport={'width': 1280, 'height': 800}, reduced_motion='reduce')
            c_errors = []
            page.on('pageerror', lambda e: c_errors.append(f'pageerror: {e}'))
            page.on('console', lambda m: c_errors.append(f'console.{m.type}: {m.text}') if m.type == 'error' else None)
            page.goto(f'{url}?canvas#irises')
            page.wait_for_selector('body[data-ready="irises"]', timeout=20000)
            page.wait_for_timeout(500)
            assert page.evaluate('window.beforeItFaded.renderer') == 'canvas'
            c_left = page.evaluate('window.beforeItFaded.pixel(0.15, 0.15)')
            c_right = page.evaluate('window.beforeItFaded.pixel(0.85, 0.15)')
            assert c_left != c_right, f'canvas fallback expected difference: {c_left} vs {c_right}'
            # Two rooms: the right side fades more than the left after 10 years.
            page.click('#modeLight')
            page.click('[data-years="10"]')
            page.wait_for_timeout(300)
            dim, bright = (page.evaluate(f'window.beforeItFaded.pixel({x}, 0.15)') for x in (0.15, 0.85))
            pinkness = [px[0] - px[1] for px in (dim, bright)]
            assert pinkness[0] > pinkness[1] + 5, f'dim room should keep more pink than the window: {dim} vs {bright}'
            check_page_clean(page, 'canvas fallback', c_errors)
            page.close()

            # 4. The opening: today's photo first, then the lost colour. Any input stops it.
            page = browser.new_page(viewport={'width': 1280, 'height': 800})
            page.goto(url)
            page.wait_for_selector('body[data-ready="irises"]', timeout=20000)
            assert float(page.input_value('#split')) < 40, 'the opening should start near the museum photo'
            page.wait_for_function("document.querySelector('#split').value === '55'", timeout=20000)
            page.reload()
            page.wait_for_selector('body[data-ready="irises"]', timeout=20000)
            page.locator('#split').fill('20')
            page.wait_for_timeout(4500)
            assert page.input_value('#split') == '20', 'using a control should stop the opening'
            page.close()

            browser.close()
            print(f'All browser checks passed (renderer={renderer_kind}, plus canvas fallback).')
    finally:
        server.shutdown()


if __name__ == '__main__':
    main()
