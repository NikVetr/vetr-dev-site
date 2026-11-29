// Regression checks for the curved-lollipop head (ALPHA-01), cusp handles (ALPHA-02), failed
// imports (ALPHA-03) and blocked or corrupt browser storage (ALPHA-04).
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openPage } from '../../scripts/landing-art/browser.mjs';

const KEY = 'motrpac-alphabet-editor-v4';
const cusp = { template: 'curved-double-stem', style: 'red', x: 2000, y: 1500, angle: 0, stemOffset: 0,
  curveStartOffset: -260, curveEndOffset: -260, curveStartPull: 840, curveEndPull: 840 };
const run = await openPage('motrpac-alphabet/');
try {
  const { page, errors } = run;

  // ALPHA-01: the closing arc of a curved lollipop is the head circle, centred on the anchor.
  const head = await page.evaluate(() => {
    const shape = makeShape('curved-lollipop', 'blue', 0, 0, 0);
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', shapePath(shape));
    const length = path.getTotalLength();
    const anchor = templates['curved-lollipop'].anchor;
    const back = curvedStemLocalTangent(shape, 0);
    let behind = 0;
    for (let i = 0; i <= 4000; i++) {
      const p = path.getPointAtLength(length * i / 4000);
      behind = Math.min(behind, (p.x - anchor.x) * back.x + (p.y - anchor.y) * back.y);
    }
    return { behind, radius: templates['curved-lollipop'].geometry.radius };
  });
  assert.ok(Math.abs(head.behind + head.radius) < 1, `head reaches ${head.behind}, not -${head.radius}, behind its anchor`);

  // ALPHA-02: handles that meet in a cusp draw and survive a reload.
  await page.evaluate(([key, shape]) => {
    const payload = JSON.parse(JSON.stringify(statePayload()));
    payload.letters.A.variants[0] = [shape];
    localStorage.setItem(key, JSON.stringify(payload));
  }, [KEY, cusp]);
  await page.reload({ waitUntil: 'networkidle' });
  assert.deepEqual(errors, []);
  assert.equal(await page.locator('#shape-layer path').count(), 1);
  assert.match(await page.locator('#shape-layer path').first().getAttribute('d') ?? '', /^M [-\d.]+,[-\d.]+ L/);

  // ALPHA-03: a malformed import is rejected before anything is replaced.
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  const before = await page.evaluate(() => JSON.stringify(statePayload().letters));
  const historyBefore = await page.evaluate(() => historyState.entries.length);
  const dir = await mkdtemp(join(tmpdir(), 'alphabet-import-'));
  const files = {
    'null-shapes.json': JSON.stringify({ letters: { A: { variants: [[null]] }, B: [null, 5] } }),
    'no-letters.json': JSON.stringify({ version: 1 }),
    'not-json.json': '{"letters": ',
  };
  for (const [name, text] of Object.entries(files)) {
    await writeFile(join(dir, name), text);
    const chooser = page.waitForEvent('filechooser');
    await page.locator('#header-import-json').click();
    await (await chooser).setFiles(join(dir, name));
    await page.waitForFunction((n) => document.querySelector('#editor-notice')?.textContent?.startsWith(n), name);
    assert.equal(await page.evaluate(() => JSON.stringify(statePayload().letters)), before, `${name} changed the alphabet`);
    assert.equal(await page.evaluate(() => historyState.entries.length), historyBefore);
  }
  // A file whose shapes are partly unusable keeps the usable ones.
  const mixed = JSON.stringify({ letters: { A: { activeVariant: 0, variants: [[null, { template: 'circle', style: 'red', x: 0, y: 0 }]] } } });
  await writeFile(join(dir, 'mixed.json'), mixed);
  const chooser = page.waitForEvent('filechooser');
  await page.locator('#header-import-json').click();
  await (await chooser).setFiles(join(dir, 'mixed.json'));
  await page.waitForFunction(() => letterShapes('A').length === 1 && letterShapes('B').length === 0);
  assert.equal(await page.locator('#editor-notice').isHidden(), true);
  assert.deepEqual(errors, []);

  // ALPHA-04a: a corrupt save starts the defaults with a notice instead of a dead page.
  await page.evaluate((key) => localStorage.setItem(key, '{"letters":'), KEY);
  await page.reload({ waitUntil: 'networkidle' });
  assert.match(await page.locator('#editor-notice').textContent() ?? '', /could not be read/);
  assert.equal(await page.evaluate(() => letterShapes('M').length), 5);

  // ALPHA-04b: with site storage blocked the editor works, warns once, and keeps undo history.
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } });
  });
  await page.reload({ waitUntil: 'networkidle' });
  assert.deepEqual(errors, []);
  assert.match(await page.locator('#editor-notice').textContent() ?? '', /not keeping the alphabet/);
  const entries = await page.evaluate(() => historyState.entries.length);
  await page.evaluate(() => { state.selectedIds.add(currentShapes()[0].id); renderAll(); });
  await page.locator('#shape-style').selectOption((await page.locator('#shape-style').inputValue()) === 'red' ? 'blue' : 'red');
  assert.equal(await page.evaluate(() => historyState.entries.length), entries + 1);
  assert.match(await page.locator('#editor-notice').textContent() ?? '', /could not save the latest change/);
  await page.locator('#undo-action').click();
  assert.equal(await page.evaluate(() => historyState.index), entries - 1);
  assert.deepEqual(errors, []);
  console.log('Robustness checks passed: curved-lollipop head, cusp handles, rejected imports, corrupt and blocked storage.');
} finally {
  await run.close();
}
