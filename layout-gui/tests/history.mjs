// node --test layout-gui/tests/history.mjs
// One Undo reverses one arrow-key or wheel edit: those edits learn whether they changed the
// layout only after mutating it, so they must record the state from before. Install Playwright
// in a tool folder or set PLAYWRIGHT.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openPage } from '../../scripts/landing-art/browser.mjs';

const rects = (/** @type {any} */ page) => page.evaluate(async () => {
    const { state } = await import(new URL('modules/state.js', location.href).href);
    return state.rects.map((/** @type {any} */ r) => [r.r0, r.c0, r.r1, r.c1]);
});

test('Undo after an arrow-key move or a wheel resize restores the layout before it', async () => {
    const app = await openPage('layout-gui/#8.8|0011;4455|');
    const { page } = app;
    try {
        const start = [[0, 0, 1, 1], [4, 4, 5, 5]];
        assert.deepEqual(await rects(page), start);
        const canvas = page.locator('#canvas');
        await canvas.focus();
        await page.keyboard.press('PageDown'); // select the first panel
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('ArrowDown');
        assert.deepEqual(await rects(page), [[1, 1, 2, 2], [4, 4, 5, 5]]);
        await page.keyboard.press('Control+z');
        assert.deepEqual(await rects(page), [[0, 1, 1, 2], [4, 4, 5, 5]], 'the first Undo reverses the last arrow');
        await page.keyboard.press('Control+z');
        assert.deepEqual(await rects(page), start);
        await page.keyboard.press('Control+Shift+z');
        assert.deepEqual(await rects(page), [[0, 1, 1, 2], [4, 4, 5, 5]], 'Redo replays the arrow');
        await page.keyboard.press('Control+z');

        // Scroll up just inside the second panel's east edge: it grows on the opposite (west) side.
        const box = await canvas.boundingBox();
        assert.ok(box);
        await page.mouse.move(box.x + box.width * 5 / 8 - 3, box.y + box.height * 4.5 / 8);
        await page.mouse.wheel(0, -100);
        await page.waitForFunction(async () => {
            const { state } = await import(new URL('modules/state.js', location.href).href);
            return state.rects[1].c0 === 3;
        });
        await page.keyboard.press('Control+z');
        assert.deepEqual(await rects(page), start, 'one Undo reverses the wheel edit');
        assert.deepEqual(app.errors, []);
    } finally {
        await app.close();
    }
});

test('a middle click deletes the panel under it and does nothing on empty canvas', async () => {
    const app = await openPage('layout-gui/#8.8|0011;4455|');
    const { page } = app;
    try {
        const box = await page.locator('#canvas').boundingBox();
        assert.ok(box);
        const at = (/** @type {number} */ col, /** @type {number} */ row) => ({ x: box.x + box.width * col / 8, y: box.y + box.height * row / 8 });
        let p = at(2.5, 2.5); // empty
        await page.mouse.click(p.x, p.y, { button: 'middle' });
        assert.deepEqual(await rects(page), [[0, 0, 1, 1], [4, 4, 5, 5]]);
        p = at(4.5, 4.5);
        await page.mouse.click(p.x, p.y, { button: 'middle' });
        assert.deepEqual(await rects(page), [[0, 0, 1, 1]]);
        await page.locator('#canvas').focus();
        await page.keyboard.press('Control+z');
        assert.deepEqual(await rects(page), [[0, 0, 1, 1], [4, 4, 5, 5]]);
        assert.deepEqual(app.errors, []);
    } finally {
        await app.close();
    }
});
