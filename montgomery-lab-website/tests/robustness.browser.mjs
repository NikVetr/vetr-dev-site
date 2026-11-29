// Two lab-site checks in a real browser: the biotech terminal shows a typed command written as
// markup as text, and the metal page renders its content with browser storage blocked. Run with
// the site served on a port:
//   PLAYWRIGHT=<path to playwright> node montgomery-lab-website/tests/robustness.browser.mjs [http://127.0.0.1:8727]
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const base = process.argv[2] || 'http://127.0.0.1:8727';
const browser = await chromium.launch();

try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${base}/montgomery-lab-website/montgomery-lab-website_biotech/index.html`);
  const hostile = '<img src=x onerror="window.__xss = 1">';
  // Submitted as the form does, whether or not the floating terminal is open at this width.
  await page.evaluate((text) => {
    const input = /** @type {HTMLInputElement} */ (document.getElementById('dockTerminalInput'));
    input.value = text;
    input.form.requestSubmit();
  }, hostile);
  const lines = page.locator('#dockTerminalOutput .terminal-line');
  assert.equal(await lines.filter({ hasText: hostile }).count(), 1, 'the prompt shows the command as typed');
  assert.equal(await lines.filter({ hasText: '<img: command not found' }).count(), 1);
  assert.equal(await page.locator('#dockTerminalOutput img').count(), 0);
  assert.equal(await page.evaluate(() => window.__xss), undefined);
  assert.deepEqual(errors, []);
  await page.close();

  const blocked = await browser.newPage();
  await blocked.addInitScript(() => {
    for (const name of ['localStorage', 'sessionStorage']) {
      Object.defineProperty(window, name, { configurable: true, get() { throw new DOMException('denied', 'SecurityError'); } });
    }
  });
  const blockedErrors = [];
  blocked.on('pageerror', (e) => blockedErrors.push(e.message));
  await blocked.goto(`${base}/montgomery-lab-website/montgomery-lab-website_metal/index.html`);
  assert.ok((await blocked.locator('#mainStage').innerText()).length > 500, 'the main content renders');
  // A pedal still switches the mode for this page, though it cannot be remembered.
  const mode = await blocked.locator('.stomp:not(.is-active)').first().evaluate((button) => { button.click(); return button.dataset.mode; });
  assert.equal(await blocked.evaluate(() => document.body.dataset.mode), mode);
  assert.deepEqual(blockedErrors, []);
  console.log('lab site robustness: ok');
} finally {
  await browser.close();
}
