// node --test layout-gui/tests/import.mjs
// Importing a project fills in what the file leaves out (an API request or the JSON code output
// has no colours), refuses a malformed file with a message before changing anything, and reads
// back everything the export writes. Install Playwright in a tool folder or set PLAYWRIGHT.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { openPage } from '../../scripts/landing-art/browser.mjs';

const view = () => import(new URL('modules/state.js', location.href).href).then(({ state }) => ({
    rows: state.rows, cols: state.cols, aspect: state.aspect, labelMode: state.labelMode,
    rects: state.rects.map((/** @type {any} */ r) => [r.r0, r.c0, r.r1, r.c1]),
    colours: state.colours,
    legend: [...document.querySelectorAll('#legendList .legend-name')].map(n => n.textContent),
    swatches: [...document.querySelectorAll('#legendList .swatch')].map(n => /** @type {HTMLElement} */ (n).style.background),
}));

test('import fills in missing colours, refuses malformed files and restores an export', async () => {
    const app = await openPage('layout-gui/');
    const { page } = app;
    /** @type {string[]} */
    const alerts = [];
    page.on('dialog', async (/** @type {any} */ dialog) => { alerts.push(dialog.message()); await dialog.dismiss(); });
    /** @param {string | object} content */
    const importFile = async (content) => {
        const chooser = page.waitForEvent('filechooser');
        await page.click('#importBtn');
        const text = typeof content === 'string' ? content : JSON.stringify(content);
        await (await chooser).setFiles({ name: 'layout.json', mimeType: 'application/json', buffer: Buffer.from(text) });
        await page.waitForTimeout(300);
    };
    try {
        // An API request: no colours, pool or names.
        await importFile({ rows: 3, cols: 4, rects: [{ r0: 0, c0: 0, r1: 1, c1: 2 }, { r0: 1, c0: 2, r1: 3, c1: 4 }], renderer: 'layout' });
        let shown = await page.evaluate(view);
        assert.deepEqual(alerts, []);
        assert.deepEqual([shown.rows, shown.cols, shown.rects], [3, 4, [[0, 0, 1, 2], [1, 2, 3, 4]]]);
        assert.equal(shown.colours.length, 2);
        assert.ok(shown.swatches.every(s => s), 'every legend entry has a colour');
        assert.deepEqual(shown.legend, ['A', 'B']);

        const before = shown;
        for (const [file, message] of /** @type {[string | object, RegExp][]} */ ([
            ['{"rows": 2,', /^Import failed: the file is not JSON\.$/],
            [{ rows: 2, cols: 2, rects: [{ r0: 0, c0: 0, r1: 3, c1: 1 }] }, /^Import failed: panel 1 needs whole-number corners/],
            [{ rows: 2, cols: 2, rects: [{ r0: 0, c0: 0, r1: 2, c1: 2 }, { r0: 1, c0: 1, r1: 2, c1: 2 }] }, /^Import failed: panels 1 and 2 overlap\.$/],
            [{ rows: 0, cols: 2, rects: [] }, /^Import failed: rows and cols/],
            [{ rows: 2, cols: 2, rects: [], aspect: -1 }, /^Import failed: aspect/],
        ])) {
            alerts.length = 0;
            await importFile(file);
            assert.equal(alerts.length, 1, JSON.stringify(file));
            assert.match(alerts[0], message);
            assert.deepEqual(await page.evaluate(view), before, 'a refused file leaves the layout as it was');
        }

        // The export carries the aspect ratio and label style, and imports back as it was.
        alerts.length = 0;
        await page.fill('#aspect', '1.5');
        await page.click('#labelSwitch button[data-mode="num"]');
        await page.evaluate(async () => {
            const { state } = await import(new URL('modules/state.js', location.href).href);
            const { update } = await import(new URL('modules/controls.js', location.href).href);
            state.aliases[1] = 'Smith, Jane';
            update();
        });
        const downloading = page.waitForEvent('download');
        await page.click('#exportBtn');
        const exported = await readFile(/** @type {string} */ (await (await downloading).path()), 'utf8');
        const saved = await page.evaluate(view);
        assert.equal(saved.aspect, 1.5);
        assert.equal(saved.labelMode, 'num');
        await page.click('#clearBtn');
        await page.fill('#aspect', '');
        await page.click('#labelSwitch button[data-mode="alpha"]');
        await importFile(exported);
        assert.deepEqual(alerts, []);
        assert.deepEqual(await page.evaluate(view), saved);
        assert.deepEqual(app.errors, []);
    } finally {
        await app.close();
    }
});
