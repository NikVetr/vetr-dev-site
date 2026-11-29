// node --test layout-gui/tests/safe-text.mjs
// Panel names and colours from a shared link or an imported file are shown as text and never
// run as markup. Install Playwright in a tool folder or set PLAYWRIGHT.
import assert from 'node:assert/strict';
import test from 'node:test';
import { openPage } from '../../scripts/landing-art/browser.mjs';

const ATTACK = '<img src=x onerror="window.__xss = (window.__xss || 0) + 1">';
const legendState = () => ({
    names: [...document.querySelectorAll('#legendList .legend-name')].map(n => n.textContent),
    swatches: [...document.querySelectorAll('#legendList .swatch')].map(n => /** @type {HTMLElement} */ (n).style.background),
    images: document.querySelectorAll('#legendList img').length,
    xss: /** @type {any} */ (window).__xss ?? 0,
});

test('a crafted link shows its panel name as text', async () => {
    const app = await openPage(`layout-gui/#2.2|0011|${encodeURIComponent(ATTACK)}`);
    try {
        await app.page.waitForTimeout(300); // time for a broken image's error event, if one existed
        const shown = await app.page.evaluate(legendState);
        assert.deepEqual(shown.names, [ATTACK]);
        assert.equal(shown.images, 0);
        assert.equal(shown.xss, 0);
        assert.deepEqual(app.errors, []);
    } finally {
        await app.close();
    }
});

test('an imported file cannot inject markup through names or colours', async () => {
    const app = await openPage('layout-gui/');
    const { page } = app;
    /** @type {string[]} */
    const alerts = [];
    page.on('dialog', async (/** @type {any} */ dialog) => { alerts.push(dialog.message()); await dialog.dismiss(); });
    /** @param {object} project */
    const importFile = async (project) => {
        const chooser = page.waitForEvent('filechooser');
        await page.click('#importBtn');
        await (await chooser).setFiles({ name: 'layout.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) });
        await page.waitForTimeout(300);
    };
    const rects = [{ r0: 0, c0: 0, r1: 1, c1: 1 }, { r0: 1, c0: 1, r1: 2, c1: 2 }];
    try {
        await importFile({ rows: 2, cols: 2, rects, aliases: [ATTACK, 'Smith & "Jones"'], colours: ['#ff0000', 'hsl(120 70% 75%)'], pool: ['#00ff00'] });
        let shown = await page.evaluate(legendState);
        assert.deepEqual(shown.names, [ATTACK, 'Smith & "Jones"']);
        assert.deepEqual(shown.swatches, ['rgb(255, 0, 0)', 'rgb(147, 236, 147)']);
        assert.equal(shown.images, 0);
        assert.equal(shown.xss, 0);
        assert.deepEqual(alerts, []);

        await importFile({ rows: 2, cols: 2, rects, aliases: ['A', 'B'], colours: ['red"><img src=x onerror="window.__xss=1"><i x="', '#00f'], pool: [] });
        shown = await page.evaluate(legendState);
        assert.equal(alerts.length, 1);
        assert.match(alerts[0], /^Import failed: colours/);
        assert.deepEqual(shown.names, [ATTACK, 'Smith & "Jones"'], 'a rejected file leaves the layout as it was');
        assert.equal(shown.images, 0);
        assert.equal(shown.xss, 0);

        await importFile({ rows: 2, cols: 2, rects, aliases: [{ html: ATTACK }], colours: ['red', 'blue'] });
        assert.equal(alerts.length, 2);
        assert.match(alerts[1], /^Import failed: panel names/);
        assert.equal((await page.evaluate(legendState)).xss, 0);
        assert.deepEqual(app.errors, []);
    } finally {
        await app.close();
    }
});
