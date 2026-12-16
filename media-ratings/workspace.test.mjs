import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { openPage } from '../scripts/landing-art/browser.mjs';
import { predict, rankChanges } from './core.mjs';
import { preferenceFingerprint } from './fingerprint.mjs';
import { discoveryRanking } from './discovery.mjs';
import { importForecasts, importRatingEntries, ratingsCSV } from './exchange.mjs';
import { jointCounts, percent } from './detail.mjs';

async function choose(page, id, value) {
  const host = page.locator('#' + id);
  await host.waitFor();
  if (await host.evaluate(node => node instanceof HTMLSelectElement)) await host.selectOption(value);
  else await host.locator('input[value="' + value + '"]').check();
  if (id === 'catalog-source') await page.waitForURL(url => url.searchParams.get('catalog') === value);
}

function choiceValue(page, id) {
  return page.locator('#' + id).evaluate(node =>
    node instanceof HTMLSelectElement ? node.value : node.querySelector('input:checked').value);
}

async function yearFilter(page, year) {
  await page.locator('#facet').click();
  await page.getByRole('checkbox', { name: /^(Release|Publication) year$/ }).check();
  for (const label of ['From year', 'Through year']) {
    await page.getByRole('spinbutton', { name: label, exact: true }).fill(String(year));
    await page.getByRole('spinbutton', { name: label, exact: true }).press('Tab');
  }
  await page.locator('#filter-apply').click();
}
async function resetFilters(page) {
  await page.locator('#facet').click();
  await page.locator('#filter-reset').click();
  await page.locator('#filter-apply').click();
}
async function exportedRatings(page) {
  const pending = page.waitForEvent('download');
  await page.locator('#save-ratings').click();
  return readFileSync(await (await pending).path(), 'utf8');
}

test('old destination ratings import by stable ID while old forecasts retain their catalog identity', () => {
  const load = (name) => JSON.parse(readFileSync(new URL(name + '.json', import.meta.url), 'utf8'));
  const old = load('stravl'),
    current = load('destinations');
  const csv = ratingsCSV(old, { 356: 0, 338: 2 });
  assert.deepEqual({ ...importRatingEntries(csv, current).ratings }, { 356: 0, 338: 2 });
  assert.throws(
    () => importForecasts('catalog,model,itemId\n' + old.name + ',latentClass,356', current),
    /current catalog/,
  );
});

test('paired counts preserve comparison rows and target columns on either item order', () => {
  const data = { scale: [0, 2], ids: ['a', 'b'], pairs: [[7, 0, 3, 5]] };
  const ab = jointCounts(data, 'a', 'b'),
    ba = jointCounts(data, 'b', 'a');
  assert.deepEqual(ab.rows, [
    [7, 3],
    [0, 5],
  ]);
  assert.deepEqual(ba.rows, [
    [7, 0],
    [3, 5],
  ]);
  assert.equal(ab.total, 15);
  assert.ok(Math.abs(ab.r - 35 / Math.sqrt(7 * 8 * 10 * 5)) < 1e-10);
  assert.equal(ab.r, ba.r);
});

test('overlap and on-demand evidence retain both orientations and large cohort totals', () => {
  const data = {
    ids: ['a', 'b', 'c'],
    scale: [0, 1],
    cohortSize: 100000,
    counts: [
      [99990, 10],
      [99980, 20],
      [99920, 80],
    ],
    packedLayout: 'binary-overlap',
    packed: Uint16Array.of(3, 5, 12),
  };
  const cells = [99912, 68, 8, 12];
  const grids = { ids: data.ids, scale: data.scale, pairGrids: new Map([[2, cells]]) };
  assert.deepEqual(jointCounts(data, 'c', 'b').rows, [
    [99912, 68],
    [8, 12],
  ]);
  assert.deepEqual(jointCounts(data, 'b', 'c'), jointCounts(grids, 'b', 'c'));
  assert.equal(jointCounts(data, 'b', 'c').total, 100000);
  const sharded = { ...data, packed: undefined, pairGrids: new Map([[2, Uint16Array.of(12)]]) };
  assert.deepEqual(jointCounts(sharded, 'c', 'b'), jointCounts(data, 'c', 'b'));
});

test('the rating tutorial waits for real answers, follows manual updates and keeps ratings on replay', async () => {
  const app = await openPage('rating-prediction/');
  const { page } = app;
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(() => localStorage.setItem('vetr:tutorials', 'on'));
    await page.reload();
    await page.click('.tutorial-offer [data-answer="yes"]');
    const next = page.locator('[data-tour="next"]');
    const highlighted = selector => page.locator(selector + '[data-tour-target]').waitFor();
    await highlighted('#search');
    await page.press('.tutorial-panel', 'ArrowRight');
    await page.fill('#search', 'no such movie');
    assert.ok(await next.isDisabled());
    await page.click('.tour-step-reset');
    assert.equal(await page.inputValue('#search'), '');
    await page.uncheck('#auto');
    await page.fill('#search', 'speed');
    await next.click();
    await highlighted('#library .choices');
    assert.ok(await next.isDisabled());
    await page.click('[data-tour-target] input[value="4"]');
    await highlighted('[data-tour="next"]');
    await next.click();
    await highlighted('#apply');
    await page.click('#apply');
    await highlighted('.information .board-head');
    await next.click();
    await highlighted('[data-key="expected"] .rank');
    await page.click('[data-tour-target]');
    await highlighted('[data-tour="next"]');
    const back = page.locator('[data-tour="back"]');
    await back.click();
    await back.click();
    assert.equal(await page.inputValue('#search'), 'speed');
    await next.click();
    await next.click();
    await highlighted('[data-key="expected"] .rank');
    await page.click('[data-tour-target]');
    await next.click();
    await highlighted('#distribution summary');
    await page.click('[data-tour-target]');
    await next.click();
    await highlighted('#exchange summary');
    await page.click('[data-tour="end"]');
    await page.click('.tutorial-offer-trigger');
    await page.click('.tutorial-offer [data-answer="yes"]');
    await highlighted('#search');
    await page.press('.tutorial-panel', 'Escape');
    await page.locator('.tutorial-panel').waitFor({ state: 'hidden' });
    assert.equal(await page.inputValue('#rated-list input:checked'), '4');
    assert.equal(await page.locator('[data-tour-target]').count(), 0);
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('catalog edits feed all rankings, detail and co-ratings at the chosen update time', async () => {
  const app = await openPage('rating-prediction/');
  const { page } = app;
  try {
    /** @type {Record<string, number>} */
    const ratings = {};
    const films = JSON.parse(readFileSync(new URL('expanded.json', import.meta.url), 'utf8'));
    await page.locator('#library .entry').first().waitFor();
    assert.equal(await page.locator('#projection-title').innerText(), 'Movie preference fingerprint');
    assert.equal(await page.locator('#profile-count').innerText(), 'Catalog baseline');
    assert.equal(await page.locator('#model [value=reference]').count(), 0);
    await choose(page, 'model', 'ratingsTags');
    const rows = page.locator('#library .entry');
    await rows.first().waitFor();
    const ids = await rows.evaluateAll((els) => els.map((el) => el.dataset.id));
    assert.deepEqual(
      ids,
      predict(films, { model: 'ratingsTags' }).predictions.map((p) => p.itemId),
    );
    assert.equal(await page.locator('.board').count(), 6);
    const box = await page.locator('.analysis').boundingBox(),
      last = await page.locator('.board').last().boundingBox();
    assert.ok(last.y + last.height < 900 && box.width > 1000);
    await page.locator('#auto').uncheck();
    for (const [idx, value] of [
      [0, 1.5],
      [1, 5],
    ]) {
      const row = page.locator('#library .entry[data-id="' + ids[idx] + '"]');
      await row.getByRole('radio', { name: value + ' stars', exact: true }).check();
      ratings[ids[idx]] = value;
    }
    assert.ok(await page.locator('#pending').isVisible());
    assert.equal(await page.locator('#profile-count').innerText(), 'Catalog baseline');
    assert.equal(await page.locator('[data-key=expected] .rank').count(), 500);
    await page.locator('#apply').click();
    assert.ok(await page.locator('#pending').isHidden());
    assert.equal(await page.locator('#profile-count').innerText(), '2 applied ratings');
    const expected = predict(films, { model: 'ratingsTags', ratings });
    const places = rankChanges(expected.predictions);
    const score = {
      expected: (p) => p.expected,
      chance: (p) => p.chance,
      ratingChange: (p) => p.shift,
      rankChange: (p) => places.get(p.itemId).change,

      precision: (p) => p.expected / Math.max(0.01, p.sd ** 2),
    };
    for (const [key, fn] of Object.entries(score)) {
      const sorted = [...expected.predictions]
        .filter((p) => !['ratingChange', 'rankChange'].includes(key) || fn(p) > 0)
        .sort((a, b) => fn(b) - fn(a));
      assert.deepEqual(
        await page
          .locator('.ranks[data-key=' + key + '] .rank')
          .evaluateAll((els) => els.map((el) => el.dataset.id)),
        sorted.map((p) => p.itemId),
      );
    }
    const pick = page.locator('.ranks[data-key=expected] .rank').first();
    await pick.focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    const item = await page.locator('#detail').getAttribute('data-id');
    assert.equal(item, await page.locator('.ranks[data-key=expected] .rank').nth(1).getAttribute('data-id'));
    assert.match(
      await page.locator('#external').getAttribute('href'),
      /^https:\/\/www\.imdb\.com\/title\/tt\d+\/$/,
    );
    const heat = page.locator('.heat');
    assert.equal(await heat.locator('tbody tr').count(), 10);
    const comp = page.locator('#comparison select');
    await comp.selectOption(ids[0]);
    assert.equal(await heat.locator('.observed th').innerText(), '1.5');
    const threshold = page.getByRole('radiogroup', { name: 'Minimum rating for chance ranking' });
    assert.equal(await threshold.getByRole('radio').count(), 10);
    await threshold.getByRole('radio', { name: '5 stars', exact: true }).click();
    await page.keyboard.press('ArrowLeft');
    assert.ok(await threshold.getByRole('radio', { name: '4.5 stars', exact: true }).isChecked());
    await page.keyboard.press('ArrowRight');
    assert.ok(await threshold.getByRole('radio', { name: '5 stars', exact: true }).isChecked());
    const atFive = predict(films, { model: 'ratingsTags', ratings, threshold: 5 }).predictions.sort(
      (a, b) => b.chance - a.chance,
    );
    assert.equal(
      await page.locator('.ranks[data-key=chance] .rank').first().getAttribute('data-id'),
      atFive[0].itemId,
    );
    assert.equal(await comp.inputValue(), ids[0]);
    assert.equal(await page.locator('#rated-list .entry').count(), 2);
    await page.locator('#auto').check();
    await page
      .locator('#rated-list .entry')
      .first()
      .getByRole('button', { name: /Clear rating/ })
      .click();
    assert.equal(await page.locator('#rated-list .entry').count(), 1);
    assert.equal(await page.locator('.ranks[data-key=expected] .rank').count(), 499);
    await page.locator('[data-key=destinations]').click();
    await rows.locator('input[aria-label=No]').first().check();
    assert.equal(await threshold.getByRole('radio').count(), 3);
    await threshold.getByRole('radio', { name: 'Maybe', exact: true }).click();
    assert.ok(await threshold.getByRole('radio', { name: 'Maybe', exact: true }).isChecked());
    const destinationRanks = page.locator('.ranks[data-key=expected] .rank');
    await destinationRanks.first().press('End');
    assert.equal(await destinationRanks.count(), 1418);
    assert.equal(await destinationRanks.last().evaluate((el) => el === document.activeElement), true);
    await page.locator('.ranks[data-key=expected] .rank[data-id="338"]').click(); // Rostock has verified map and article links.
    assert.match(
      await page.locator('#external').getAttribute('href'),
      /^https:\/\/www\.openstreetmap\.org\/(node|way|relation)\/\d+$/,
    );
    assert.match(
      await page.getByRole('link', { name: 'Wikipedia' }).getAttribute('href'),
      /^https:\/\/en\.wikipedia\.org\/wiki\//,
    );
    assert.equal(await page.locator('#projection-title').innerText(), 'City preference fingerprint');
    assert.equal(await page.getByRole('combobox', {name: 'Prediction model'}).isDisabled(), true);
    assert.equal(await page.locator('#score-preview').innerText(), 'Log loss 0.5799');
    await page.locator('#model-scores summary').click();
    assert.match(await page.locator('#score-details').innerText(), /no calibration gap or predictive interval coverage/);
    await page.locator('#model-scores summary').click();
    await page.locator('#profile-method summary').click();
    assert.match(await page.locator('#weights').innerText(), /Taste components/);
    await page.setViewportSize({ width: 320, height: 844 });
    const choicesFitOneLine = () =>
      page.locator('#threshold, .info-row .choices').evaluateAll(
        (groups) =>
          groups.length > 1 &&
          groups.every((group) => {
            const cells = group.querySelectorAll('label');
            return (
              group.scrollWidth <= group.clientWidth + 1 &&
              cells[0].getBoundingClientRect().top === cells[cells.length - 1].getBoundingClientRect().top
            );
          }),
      );
    assert.ok(await choicesFitOneLine());
    await page.locator('#domains [data-key=expanded]').click();
    assert.equal(await page.locator('#rated-count').innerText(), '1 / 500');
    assert.ok(await choicesFitOneLine());
    await page.locator('#search').fill('Shawshank');
    assert.equal(await page.locator('#library .entry:visible').count(), 1);
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.locator('.ranks[data-key=expected] .rank').first().click();
    assert.ok(
      await page.locator('#library .catalog-highlight').evaluate((e) => e.contains(document.activeElement)),
    );
    const custom = {
      name: 'Two entries',
      domain: 'books',
      items: [
        { itemId: '356', title: 'Alpha', annotations: { year: 1984 } },
        { itemId: '2', title: 'Beta' },
      ],
      scale: [0, 3],
      models: {
        fit: {
          kind: 'latent-class',
          components: [
            {
              weight: 1,
              probabilities: [
                [0.2, 0.8],
                [0.4, 0.6],
              ],
            },
          ],
        },
      },
    };
    await page.locator('#file').setInputFiles({
      name: 'catalog.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(custom)),
    });
    await page.getByRole('heading', { name: 'Book preference fingerprint' }).waitFor();
    await yearFilter(page, 1984);
    assert.equal(await page.locator('#library .entry:visible').count(), 2);
    assert.equal(await page.locator('[data-key=expected] .rank').count(), 1);
    await resetFilters(page);
    await page.getByRole('radio', { name: '0', exact: true }).first().check();
    assert.equal(await page.locator('#projection-title').innerText(), 'Book preference fingerprint');
    assert.ok(await page.locator('#external').isHidden());
    await rows.getByRole('radio', { name: '3', exact: true }).last().check();
    assert.ok(await page.locator('#detail').isHidden());
    assert.match(await page.locator('.board').first().innerText(), /All entries rated/);
    await page
      .locator('#file')
      .setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
    await page
      .locator('#status')
      .getByText(/Could not open catalog/)
      .waitFor();
    assert.equal(await page.locator('#rated-count').innerText(), '2 / 2');
    assert.deepEqual(app.errors, []);
  } finally {
    await app.close();
  }
});

test('expanded catalog, information ratings, sampled scatter, projections, and exchange', async () => {
  const app = await openPage('rating-prediction/');
  const p = app.page;
  try {
    await p.locator('#library .entry').first().waitFor();
    assert.equal(await choiceValue(p, 'model'), 'personalized');
    const centers = await Promise.all(['#facet', '#scatter-toggle', '#model'].map(selector =>
      p.locator(selector).evaluate(element => {
        const {top, height} = element.getBoundingClientRect();
        return top + height / 2;
      })));
    assert.ok(Math.max(...centers) - Math.min(...centers) < 1, 'Header controls share a vertical center');
    assert.equal(await p.locator('#library .entry').count(), 500);
    await p.locator('.ranks[data-key=expected] .rank[data-id="50"]').click();
    assert.equal(
      await p.getByRole('link', { name: 'Rotten Tomatoes' }).getAttribute('href'),
      'https://www.rottentomatoes.com/m/usual_suspects',
    );
    assert.equal(
      await p.getByRole('link', { name: 'Wikipedia' }).getAttribute('href'),
      'https://en.wikipedia.org/wiki/The_Usual_Suspects',
    );
    await p.locator('#search').fill('Harry Potter');
    assert.equal(await p.locator('#library .entry:visible').count(), 8);
    await p.locator('#search').fill('');
    const d = p.locator('#divider');
    await d.focus();
    await p.keyboard.press('ArrowUp');
    assert.equal(await d.getAttribute('aria-valuenow'), '60');
    const box = await d.boundingBox();
    await p.mouse.move(box.x + 50, box.y + box.height / 2);
    await p.mouse.down();
    await p.mouse.move(box.x + 50, box.y - 20);
    await p.mouse.up();
    assert.ok(Number(await d.getAttribute('aria-valuenow')) < 60);
    assert.equal(await p.locator('.board .ranks').first().getAttribute('data-key'), 'information');
    const quick = p.locator('.info-row').first(),
      id = await quick.getAttribute('data-id');
    await quick.getByRole('radio', { name: '4.5 stars', exact: true }).check();
    assert.equal(await p.locator('#rated-list .entry').getAttribute('data-id'), id);
    assert.ok(
      await p
        .locator('#library .entry[data-id="' + id + '"]')
        .getByRole('radio', { name: '4.5 stars', exact: true })
        .isChecked(),
    );
    await p.locator('.info-row[data-id="' + id + '"]').waitFor({ state: 'detached' });
    assert.equal(await p.locator('#library .entry').count(), 500);
    const changeBoard = p.locator('[data-key=ratingChange]');
    if (!(await changeBoard.locator('.rank').count()))
      await p.getByRole('button', { name: 'Rating change: biggest gains. Show falls' }).click();
    const shift = changeBoard.locator('.forecast-row').first();
    const target = await shift.getAttribute('data-id');
    assert.match(await shift.locator('.score').innerText(), /\d+\.\d{2} → \d+\.\d{2} \([+-]\d+\.\d{2}\)/);
    assert.equal(
      await shift.locator('.shift-delta').evaluate((el) => el.classList.contains('rise')),
      (await shift.locator('.shift-delta').innerText()).startsWith('(+'),
    );
    await p.locator('#search').fill('not-a-film');
    await shift.locator('.rank').click();
    assert.ok(await p.locator('#library .entry[data-id="' + target + '"]').isVisible());
    assert.ok(
      await p
        .locator('#library .entry[data-id="' + target + '"] input')
        .first()
        .evaluate((e) => document.activeElement === e),
    );
    await p.locator('#facet').click();
    await p
      .locator('#filter-fields')
      .getByRole('checkbox', { name: /^Adventure / })
      .check();
    await p.locator('#filter-apply').click();
    assert.equal(await p.locator('#library .entry:visible').count(), 500);
    assert.ok((await p.locator('[data-key=expected] .rank').count()) < 500);
    await resetFilters(p);
    await p.locator('.heat').waitFor();
    await p.getByText('Sampled latent scores', { exact: true }).click();
    await p.locator('#comparison svg circle').first().waitFor();
    assert.match(await p.locator('#axes .axis-fraction').first().getAttribute('title'), /between-group variance/);
    await p.locator('#threshold').getByRole('radio', { name: '4.5 stars', exact: true }).click();
    await p.locator('#exchange summary').click();
    const download = p.waitForEvent('download');
    await p.locator('#save-forecasts').click();
    const f = await download;
    await p
      .locator('#prediction-file')
      .setInputFiles({ name: 'predictions.csv', mimeType: 'text/csv', buffer: readFileSync(await f.path()) });
    await p.locator('#snapshot tbody tr').first().waitFor();
    assert.equal(await p.locator('#snapshot tbody tr').count(), 499);
    assert.equal(await p.locator('#snapshot tbody tr').first().locator('td').nth(5).innerText(), '4.5');
    const ratingfile = p.waitForEvent('download');
    await p.locator('#save-ratings').click();
    const supplied = readFileSync(await (await ratingfile).path());
    await p.locator('#rated-list .clear').click();
    await p
      .locator('#rating-file')
      .setInputFiles({ name: 'ratings.csv', mimeType: 'text/csv', buffer: supplied });
    await p.locator('#rated-list .entry').waitFor();
    assert.equal(await p.locator('#rated-list .entry').getAttribute('data-id'), id);
    const hybrid = await p.locator('[data-key=expected] .rank').first().innerText();
    await choose(p, 'model', 'latentClass');
    assert.equal(await p.locator('#rated-list .entry').getAttribute('data-id'), id);
    assert.match(await p.locator('#axes .axis-fraction').first().getAttribute('title'), /between-group variance/);
    await choose(p, 'model', 'personalized');
    assert.equal(await p.locator('[data-key=expected] .rank').first().innerText(), hybrid);
    assert.match(await p.locator('#formula').innerText(), /similar films/);
    // The 500-axis reference remains usable when explicitly supplied in an imported catalog.
    await p.locator('#file').setInputFiles(fileURLToPath(new URL('expanded.json', import.meta.url)));
    await p.locator('#domains [data-key=custom][aria-pressed=true]').waitFor();
    await choose(p, 'model', 'reference');
    await p
      .locator('#library .entry[data-id="' + id + '"]')
      .getByRole('radio', { name: '4.5 stars', exact: true })
      .check();
    const shares = await p.locator('#axes .axis-fraction').allTextContents();
    assert.ok(shares.length < 499 && shares.every(value => parseFloat(value) >= 1));
    await p.getByRole('checkbox', { name: 'Remove overall rating level' }).uncheck();
    assert.equal(await p.locator('#taste-plot polyline').count(), 2);
    await p.locator('#small-components').check();
    await p.getByLabel('Vertical principal component').selectOption('499');
    assert.match(await p.locator('#taste-plot svg').getAttribute('aria-label'), /PC500/);
    assert.equal(await p.locator('#taste-plot polyline').count(), 2);
    assert.deepEqual(app.errors, []);
  } finally {
    await app.close();
  }
});

test('familiar next ratings, rank drops and in-place rating work across recommendation boards', async () => {
  const app = await openPage('rating-prediction/');
  const p = app.page;
  try {
    const firstInfo = p.locator('.info-row').first();
    const familiar = p.locator('#weight-familiarity');
    await firstInfo.waitFor();
    assert.equal(await familiar.inputValue(), '50');
    assert.equal(await p.locator('#scale-help').isVisible(), false);
    assert.equal(await p.locator('.catalog-tools').getByText(/All titles/).count(), 0);
    const information = p.locator('.information');
    const eraser = information.locator('.info-row[data-id="786"] .score');
    const bits = await eraser.textContent();
    assert.match(bits, /^0\.\d{3} bits$/);
    await information.getByRole('button', { name: /Set familiarity weight to 100%/ }).click();
    assert.equal(await familiar.inputValue(), '100');
    assert.equal(await firstInfo.getAttribute('data-id'), '356'); // Most rated in the catalog.
    assert.equal(await eraser.textContent(), bits);
    await information.getByRole('button', { name: /Set familiarity weight to 0%/ }).click();
    assert.equal(await familiar.inputValue(), '0');
    assert.equal(await eraser.textContent(), bits);
    assert.equal(await firstInfo.getAttribute('data-id'), '786'); // Eraser
    await familiar.fill('50');
    const header = p.locator('.information .board-head');
    assert.equal(await header.locator('small').count(), 0);
    const left = await header.locator('h3').boundingBox(),
      right = await familiar.boundingBox();
    assert.ok(right.width >= 96 && right.x >= left.x + left.width && right.y < left.y + left.height + 15);
    await yearFilter(p, 1999);
    const from1999 = p.locator('[data-key=expected] .rank');
    assert.ok((await from1999.count()) > 1);
    assert.ok((await from1999.allTextContents()).every((t) => t.includes('(1999)')));
    assert.equal(await p.locator('#library .entry:visible').count(), 500);
    await resetFilters(p);
    const firstRow = p.locator('[data-key=expected] .forecast-row').first();
    const metric = firstRow.locator('.quick-rate');
    await firstRow.locator('.rank').hover();
    assert.equal(await metric.locator('.rate-cue').evaluate((e) => getComputedStyle(e).opacity), '0');
    await metric.hover();
    assert.equal(await metric.locator('.score').evaluate((e) => getComputedStyle(e).opacity), '0');
    const rowHeight = (await firstRow.boundingBox()).height;
    await metric.click();
    const pop = firstRow.locator(':popover-open');
    const buttonBox = await metric.boundingBox(),
      popBox = await pop.boundingBox();
    assert.ok(popBox.x >= buttonBox.x + buttonBox.width);
    assert.equal((await firstRow.boundingBox()).height, rowHeight);
    await p.keyboard.press('Escape');
    assert.equal(await metric.getAttribute('aria-expanded'), 'false');
    assert.ok(await metric.evaluate((e) => e === document.activeElement));
    const cutoffHeading = p.locator('h3:has(#threshold)');
    assert.match(await cutoffHeading.innerText(), /Chance of ≥\s*\(4\)/);
    await choose(p, 'model', 'ratingsTags'); // Reproduce the all-rising two-film baseline.
    for (const id of ['2571', '5618'])
      await p
        .locator('#library .entry[data-id="' + id + '"]')
        .getByRole('radio', { name: '5 stars', exact: true })
        .check();
    const direction = (panel) => p.getByRole('button', { name: new RegExp('^' + panel + ': biggest') });
    assert.equal(await direction('Rating change').getAttribute('data-direction'), 'up');
    assert.equal(await p.locator('[data-key=ratingChange] .rank').count(), 498);
    await direction('Rating change').click();
    assert.match(
      await p.locator('[data-key=ratingChange] .note').innerText(),
      /All 498 predicted ratings rose/,
    );
    await direction('Rank change').click();
    assert.equal(await p.locator('[data-key=rankChange] .rank').count(), 237);
    assert.match(
      await p.locator('[data-key=rankChange] .forecast-row .score').first().innerText(),
      /^#\d+ → #\d+ \(-\d+\)$/,
    );
    await direction('Rating change').click();
    const horizontal = p.getByLabel('Horizontal principal component');
    const vertical = p.getByLabel('Vertical principal component');
    if (await p.locator('#small-components').isVisible()) await p.locator('#small-components').check();
    assert.equal(await horizontal.locator('option').count(), 7);
    await horizontal.selectOption('6');
    await vertical.selectOption('6');
    assert.equal(await horizontal.inputValue(), '1'); // selecting the other axis swaps positions
    assert.match(await p.locator('#taste-plot svg').getAttribute('aria-label'), /PC7/);
    const center = p.getByRole('checkbox', { name: 'Remove overall rating level' });
    const expectedFirst = await p.locator('[data-key=expected] .rank').first().innerText();
    assert.ok(await center.isChecked());
    await center.uncheck();
    assert.equal(await horizontal.inputValue(), '0');
    assert.equal(await p.locator('[data-key=expected] .rank').first().innerText(), expectedFirst);
    const labels = await p.locator('#axes .axis-pole').allTextContents();
    assert.ok(labels.length > 0);
    assert.equal(new Set(labels).size, labels.length);
    const rail = p.locator('#axes input').first(), examples = p.locator('#axes .axis-examples').first();
    await rail.focus();
    await rail.press('Home');
    const low = await examples.innerText();
    await rail.press('End');
    assert.notEqual(await examples.innerText(), low);
    await center.check();
    await p.locator('#profile-method summary').click();
    const member = p.locator('#memberships button[data-class-index="2"]');
    await member.hover();
    assert.match(await p.locator('#class-signature').innerText(), /Most distinctive answer/);
    await member.click();
    await p.mouse.move(0, 0);
    assert.equal(await member.getAttribute('aria-pressed'), 'true');
    assert.match(await p.locator('#class-signature').innerText(), /Viewer group 3/);
    assert.match(await p.locator('#class-signature').innerText(), /Half stars account for/);
    await member.focus();
    await p.keyboard.press('Escape');
    assert.equal(await member.getAttribute('aria-pressed'), 'false');
    await p.locator('#auto').uncheck();
    for (const key of ['expected', 'chance', 'rankChange', 'ratingChange', 'precision']) {
      const row = p.locator('.ranks[data-key=' + key + '] .forecast-row').first();
      await row.locator('.quick-rate').click();
      const id = await row.getAttribute('data-id');
      await row.getByRole('radio', { name: '2.5 stars', exact: true }).check();
      assert.ok(
        await p
          .locator('#library .catalog-highlight[data-id="' + id + '"]')
          .getByRole('radio', { name: '2.5 stars', exact: true })
          .isChecked(),
      );
      assert.ok(await row.getByRole('radio', { name: '2.5 stars', exact: true }).isChecked());
      await row.locator('.quick-rate').click();
      assert.equal(await row.locator('.choices').count(), 0);
    }
    const row = p.locator('[data-key=expected] .forecast-row').nth(15);
    const id = await row.getAttribute('data-id');
    await p.locator('#search').fill('absent title');
    await row.locator('.rank').click();
    assert.equal(await p.locator('#search').inputValue(), '');
    assert.ok(
      await p
        .locator('#library .catalog-highlight[data-id="' + id + '"]')
        .evaluate((e) => e.contains(document.activeElement)),
    );
    await p.getByRole('combobox', { name: 'Sort by', exact: true }).selectOption('budget');
    await p.locator('#facet').click();
    await p.locator('#filter-fields summary').getByText('Production budget', { exact: true }).click();
    await p
      .locator('#filter-fields')
      .getByRole('checkbox', { name: /^\$100M to <\$500M / })
      .check();
    const adventure = p.locator('#filter-fields').getByRole('checkbox', { name: /^Adventure / });
    await adventure.check();
    const matches = parseInt(await p.locator('#filter-matches').innerText(), 10);
    await p.locator('#filter-apply').click();
    assert.equal(await p.locator('[data-key=expected] .rank').count(), matches);
    assert.equal(await p.locator('#library .entry:visible').count(), 500);
    assert.match(await p.locator('#annotations').innerText(), /Adventure/);
    await p.locator('#more-metadata summary').click();
    assert.match(await p.locator('#more-metadata dl').innerText(), /Production budget/);
    await p.locator('#domains [data-key=destinations]').click();
    await p.locator('#projection-title').getByText('City preference fingerprint').waitFor();
    assert.equal(await familiar.inputValue(), '50');
    assert.match(await firstInfo.locator('.score').getAttribute('title'), /familiarity percentile/);
    await p.locator('#auto').check();
    const city = p.locator('[data-key=chance] .forecast-row').first();
    const cityId = await city.getAttribute('data-id');
    await city.locator('.quick-rate').click();
    await city.getByRole('radio', { name: 'Yes', exact: true }).click();
    assert.equal(await p.locator('#rated-list .entry').getAttribute('data-id'), cityId);
    assert.equal(await p.locator('.forecast-row[data-id="' + cityId + '"]').count(), 0);
    assert.deepEqual(app.errors, []);
  } finally {
    await app.close();
  }
});

test('volunteered and prompted film ratings keep their source through model switches, drafts and CSV', async () => {
  const app = await openPage('rating-prediction/');
  const p = app.page;
  try {
    await p.locator('#library .entry').first().waitFor();
    assert.equal(await choiceValue(p, 'model'), 'personalized');
    await choose(p, 'model', 'ratingsTags');
    const shelf = (id) => p.locator('#library .entry[data-id="' + id + '"]');
    const rated = (id) => p.locator('#rated-list .entry[data-id="' + id + '"]');
    await p.locator('#exchange summary').click();
    const load = (buffer) =>
      p.locator('#rating-file').setInputFiles({ name: 'ratings.csv', mimeType: 'text/csv', buffer });
    const sources = async () =>
      importRatingEntries(
        await exportedRatings(p),
        JSON.parse(readFileSync(new URL('expanded.json', import.meta.url), 'utf8')),
      ).sources;
    const stars = (row, value) => row.getByRole('radio', { name: value + ' stars', exact: true }).click();
    await stars(shelf('2571'), 5);
    const prompt = p.locator('.info-row').first();
    const suggested = await prompt.getAttribute('data-id');
    await stars(prompt, 4);
    await choose(p, 'model', 'personalized');
    const note = p.locator('#choice-note');
    assert.match(await note.innerText(), /picked 1 of 2/);
    assert.equal((await sources())['2571'], 'volunteered');
    assert.equal((await sources())[suggested], 'suggested');
    const rank = p.locator('[data-key=expected] .forecast-row').first();
    const followed = await rank.getAttribute('data-id');
    await rank.locator('.rank').click();
    await stars(shelf(followed), 3);
    assert.equal((await sources())[followed], 'suggested');
    await stars(shelf(followed), 4);
    assert.equal((await sources())[followed], 'suggested');
    await p.locator('#auto').uncheck();
    await load(Buffer.from('itemId,rating,source\n' + followed + ',4,volunteered\n'));
    await choose(p, 'model', 'latentClass');
    assert.equal(await note.evaluate(el => el.hidden), true);
    await choose(p, 'model', 'personalized');
    assert.ok(await p.locator('#pending').isVisible());
    assert.match(await note.innerText(), /picked 1 of 3/);
    await p.locator('#apply').click();
    assert.match(await note.innerText(), /picked 2 of 3/);
    const file = Buffer.from(await exportedRatings(p));
    for (const id of [followed, suggested])
      await p.locator('#rated-list .entry[data-id="' + id + '"] .clear').click();
    await load(file);
    await rated(suggested).waitFor();
    assert.equal((await sources())[suggested], 'suggested');
    assert.equal((await sources())[followed], 'volunteered');
    const legacy = await p.locator('[data-key=expected] .rank').first().getAttribute('data-id');
    await load(Buffer.from('itemId,rating\n' + legacy + ',3\n2571,4\n'));
    await rated(legacy).waitFor();
    assert.equal((await sources())[legacy], 'unknown');
    assert.equal((await sources())['2571'], 'volunteered');
    await load(Buffer.from('itemId,rating,source\n2571,5,unknown\n' + legacy + ',5,typo\n'));
    await p.locator('#status').getByText('Unknown rating source in row 3.').waitFor();
    assert.equal((await sources())['2571'], 'volunteered');
    await p.locator('#auto').check();
    assert.match(await note.innerText(), /picked 2 of 4/);
    const quick = p.locator('[data-key=chance] .forecast-row').first();
    const quickId = await quick.getAttribute('data-id');
    await quick.locator('.quick-rate').click();
    await stars(quick, 4);
    assert.equal((await sources())[quickId], 'suggested');
    await p.locator('#domains [data-key=destinations]').click();
    await p.locator('#projection-title').getByText('City preference fingerprint').waitFor();
    assert.equal(await p.locator('#model [value=titleChoice]').count(), 0);
    assert.equal(await note.evaluate(el => el.hidden), true);
    assert.deepEqual(app.errors, []);
  } finally {
    await app.close();
  }
});

test('dated ratings round-trip and update the catalog prior, rankings and automatically recorded submission date', async () => {
  const app = await openPage('rating-prediction/');
  const p = app.page;
  try {
    const rated = (id) => p.locator('#rated-list .entry[data-id="' + id + '"]');
    const file = (buffer) =>
      p.locator('#rating-file').setInputFiles({ name: 'ratings.csv', mimeType: 'text/csv', buffer });
    await p.locator('#library .entry').first().waitFor();
    await p
      .locator('#library .entry[data-id="2571"]')
      .getByRole('radio', { name: '5 stars', exact: true })
      .click();
    await choose(p, 'model', 'personalized');
    await p.locator('#exchange summary').click();
    const films = JSON.parse(readFileSync(new URL('expanded.json', import.meta.url), 'utf8'));
    const dates = async () => importRatingEntries(await exportedRatings(p), films).ratedOn;
    assert.equal((await dates())['2571'], new Date().toISOString().slice(0, 10));
    assert.equal(await p.locator('#rated-list select, #rated-list input[type="date"]').count(), 0);
    await p.locator('#auto').uncheck();
    await file(Buffer.from('itemId,rating,source,ratedOn\n2571,5,suggested,2000-04-05\n'));
    const note = p.locator('#choice-note');
    assert.match(await note.innerText(), /uses 2019/);
    await file(Buffer.from('itemId,rating\n356,2\n'));
    await rated('356').waitFor();
    assert.equal((await dates())['356'], '');
    await p.locator('#apply').click();
    assert.match(await note.innerText(), /uses 2000/);
    const expected = predict(films, {
      model: 'personalized', volunteered: [],
      ratings: { 2571: 5, 356: 2 },
      ratedOn: { 2571: '2000-04-05' },
    });
    const top = expected.predictions[0],
      first = p.locator('[data-key=expected] .forecast-row').first();
    assert.equal(await first.getAttribute('data-id'), top.itemId);
    await first.locator('.rank').click();
    assert.equal(await p.locator('#metrics dd').first().innerText(), top.prior.toFixed(2));
    assert.equal(
      await p.locator('#library .entry[data-id="' + top.itemId + '"] .entry-meta').innerText(),
      top.prior.toFixed(2),
    );
    await file(Buffer.from('itemId,rating,ratedOn\n2571,1,2015-02-29\n'));
    await p
      .locator('#status')
      .getByText(/YYYY-MM-DD/)
      .waitFor();
    assert.equal((await dates())['2571'], '2000-04-05');
    const download = p.waitForEvent('download');
    await p.locator('#save-ratings').click();
    const csv = readFileSync(await (await download).path());
    assert.match(csv.toString(), /ratedOn/);
    await rated('2571').locator('.clear').click();
    await file(csv);
    await rated('2571').waitFor();
    assert.equal((await dates())['2571'], '2000-04-05');
    assert.equal((await dates())['356'], '');
    await file(Buffer.from('itemId,rating,ratedOn\n2571,5,\n'));
    await p.locator('#auto').check();
    assert.match(await note.innerText(), /Undated/);
    const undated = predict(films, { model: 'personalized', ratings: { 2571: 5, 356: 2 }, volunteered: [] });
    assert.equal(await p.locator('[data-key=expected] .forecast-row').first().getAttribute('data-id'), undated.predictions[0].itemId);
    assert.equal(await p.locator('.rating-date').count(), 0);
    assert.deepEqual(app.errors, []);
  } finally {
    await app.close();
  }
});

test('quick rating uses the full catalog, supports undo and attributes prompted answers correctly', async () => {
  const app = await openPage('rating-prediction/');
  const p = app.page;
  try {
    const card = p.locator('#rapid-card'),
      dialog = p.locator('#rapid-rating');
    const start = p.getByRole('button', { name: 'Quick rate', exact: true });
    const rated = (id) => p.locator('#rated-list .entry[data-id="' + id + '"]');
    await p.locator('.info-row').first().waitFor();
    const first = await p.locator('.info-row').first().getAttribute('data-id');
    await yearFilter(p, 1999);
    assert.equal(await p.locator('.info-row').first().getAttribute('data-id'), first);
    await p.locator('#auto').uncheck();
    await start.click();
    assert.equal(await p.locator('#rapid-order').inputValue(), 'info');
    await p.locator('#rapid-familiarity').press('End');
    assert.equal(await p.locator('#weight-familiarity').inputValue(), '100');
    await p.locator('#rapid-familiarity').fill('50');
    await card.focus();
    assert.equal(await card.getAttribute('data-id'), first);
    assert.equal(await p.locator('#rapid-values [aria-pressed=true]').getAttribute('aria-label'), 'Rate 3 ★');
    assert.match(await p.locator('#rapid-progress').innerText(), /500 remaining/);
    await p.keyboard.down('6');
    assert.equal(await p.locator('#rapid-values .key-held').getAttribute('aria-label'), 'Rate 3.5 ★');
    assert.equal(await card.getAttribute('data-id'), first);
    await p.keyboard.up('6');
    const second = await card.getAttribute('data-id');
    assert.notEqual(first, second);
    await p.keyboard.press('s');
    assert.notEqual(await card.getAttribute('data-id'), second);
    await p.keyboard.press('b');
    assert.equal(await card.getAttribute('data-id'), second);
    await p.keyboard.press('Backspace');
    assert.equal(await card.getAttribute('data-id'), first);
    await p.keyboard.press('ArrowRight'); // Revise the previous 3.5 to four stars.
    await p.keyboard.press('Enter');
    await p.locator('#rapid-order').selectOption('title');
    const alphabetical = await card.getAttribute('data-id');
    await p.keyboard.press('1');
    await p.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await rated(first).locator('input:checked').inputValue(), '4');
    assert.equal(await rated(alphabetical).locator('input:checked').inputValue(), '1');
    await p.locator('#exchange summary').click();
    const films = JSON.parse(readFileSync(new URL('expanded.json', import.meta.url), 'utf8'));
    const saved = importRatingEntries(await exportedRatings(p), films);
    assert.equal(saved.sources[first], 'suggested');
    assert.equal(saved.ratedOn[first], new Date().toISOString().slice(0, 10));
    assert.equal(await p.locator('#profile-count').innerText(), 'Catalog baseline');
    await p.locator('#apply').click();
    assert.equal(await p.locator('#profile-count').innerText(), '2 applied ratings');
    assert.ok((await p.locator('#rated-list input:checked').count()) === 2);
    await p.locator('#clear-all').click();
    assert.equal(await p.locator('#rated-list .entry').count(), 0);
    assert.ok(await p.locator('#pending').isVisible());
    await p.locator('#clear-all').click();
    assert.equal(importRatingEntries(await exportedRatings(p), films).sources[first], 'suggested');
    assert.ok(await p.locator('#pending').isHidden());
    await p.locator('#domains [data-key=destinations]').click();
    await p.getByRole('heading', { name: 'City preference fingerprint' }).waitFor();
    await start.click();
    assert.equal(await dialog.locator('#rapid-values button').count(), 3);
    assert.equal(
      await dialog.locator('#rapid-values [aria-pressed=true]').getAttribute('aria-label'),
      'Rate Maybe',
    );
    await p.keyboard.press('Escape');
    await p.locator('#facet').click();
    await p.locator('#filter-fields summary').getByText('Country', { exact: true }).click();
    const singleCountry = p
      .locator('#filter-fields details[open] label')
      .filter({ has: p.locator('small', { hasText: /^1$/ }) })
      .first();
    await singleCountry.locator('input').check();
    await p.locator('#filter-rating-items').check();
    await p.locator('#filter-apply').click();
    assert.equal(await p.locator('#library .entry:visible').count(), 1);
    assert.equal(await p.locator('.info-row').count(), 1);
    await start.click();
    assert.match(await p.locator('#rapid-progress').innerText(), /1 remaining/);
    await p.keyboard.press('s');
    assert.ok(await dialog.getByText('You’ve reached the end').isVisible());
    await dialog.locator('#rapid-back').click();
    await dialog.getByRole('button', { name: 'Rate Yes', exact: true }).click();
    await dialog.getByRole('button', { name: 'Done', exact: true }).click();
    assert.equal(await p.locator('#rated-list input:checked').inputValue(), '2');
    await p.locator('#facet').click();
    await p.locator('#filter-reset').click();
    assert.equal(await p.locator('#filter-rating-items').isChecked(), false);
    await p.keyboard.press('Escape');
    assert.equal(await p.locator('#library .entry:visible').count(), 1);
    await resetFilters(p);
    assert.equal(await p.locator('#library .entry:visible').count(), 1419);
    assert.deepEqual(app.errors, []);
  } finally {
    await app.close();
  }
});

test('new catalogs use their native scales, source links, observed pairs and independent rating shelves', async () => {
  const app = await openPage('rating-prediction/', { width: 390, height: 844 });
  const p = app.page;
  try {
    for (const [key, fingerprint, midpoint, source] of [
      ['book-crossing', 'Book', '6', 'Book-Crossing'],
      ['books', 'Book', '3 ★', 'Goodreads'],
      ['anime', 'Anime', '6', 'MyAnimeList'],
      ['podcasts', 'Podcast', '3 ★', 'Apple Podcasts'],
      ['albums', 'Album', '3 ★', 'MusicBrainz'],
      ['boardgames', 'Tabletop', '3 ★', 'Amazon'],
      ['food', 'Recipe', '3 ★', 'Food.com'],
      ['recipes', 'Recipe', '3 ★', 'Taste of Home'],
      ['tv', 'TV', '3 ★', 'TVmaze'],
      ['cocktails', 'Cocktail', '3 ★', 'Food.com'],
    ]) {
      const data = JSON.parse(readFileSync(new URL(key + '.json', import.meta.url), 'utf8'));
      if (key === 'cocktails' && await p.locator('#domain-cocktails').isHidden()) await p.locator('#explore-catalogs').click();
      if (key === 'book-crossing') await p.locator('#domains [data-key=books]').click();
      else if (['recipes', 'books'].includes(key)) await choose(p, 'catalog-source', key);
      else await p.locator('#domains [data-key="' + key + '"]').click();
      await p.waitForFunction(
        (name) => document.querySelector('#context').textContent.startsWith(name),
        data.name,
      );
      await p.getByRole('heading', { name: fingerprint + ' preference fingerprint' }).waitFor();
      assert.equal(await p.locator('#library .entry').count(), data.items.length);
      await p.locator('#quick-session').click();
      assert.equal(
        await p.locator('#rapid-values [aria-pressed=true]').getAttribute('aria-label'),
        'Rate ' + midpoint,
      );
      await p.keyboard.press('Enter');
      await p.locator('#rapid-rating form button').click();
      await p.locator('#comparison .heat').waitFor();
      assert.equal(await p.locator('#rated-list .entry').count(), 1);
      const selectedId = await p.locator('#detail').getAttribute('data-id');
      const selectedItem = data.items.find((it) => it.itemId === selectedId);
      assert.equal(
        await p.locator('#external').innerText(),
        (selectedItem.annotations.linkLabel ?? data.linkLabel ?? source) + ' ↗',
      );
      if (key === 'books') {
        await p.locator('#facet').click();
        await p.getByRole('checkbox', { name: 'Publication year', exact: true }).waitFor();
        await p.keyboard.press('Escape');
      }
    }
    assert.deepEqual(app.errors, []);
  } finally {
    await app.close();
  }
});

test('binary catalogs predict explicit recommendations or recorded actions and distinguish no from a skip', async () => {
  const app = await openPage('rating-prediction/', { width: 1440, height: 900 });
  const p = app.page;
  try {
    for (const key of ['subreddits', 'fanfiction', 'webfiction', 'games']) {
      const data = JSON.parse(readFileSync(new URL(key + '.json', import.meta.url), 'utf8'));
      if (key === 'subreddits' && await p.locator('#domain-subreddits').isHidden()) await p.locator('#explore-catalogs').click();
      await p.locator('header #domains button[data-key="' + key + '"]').click();
      if (['games', 'webfiction', 'fanfiction'].includes(key)) {
        await p.locator('#domains [data-key="' + key + '"][aria-pressed=true]').waitFor();
        await choose(p, 'catalog-source', key);
      }
      await p
        .getByRole('heading', {
          name:
            key === 'games'
              ? 'Chance of thumbs up'
              : key === 'subreddits'
                ? 'Chance of a reply'
                : 'Chance of kudos',
        })
        .waitFor();
      // Fanfiction and original fiction share a probability heading; wait for the actual switch.
      await p.waitForFunction(
        (k) => document.querySelector('#domains button[aria-pressed=true]')?.getAttribute('data-key') === k,
        key,
      );
      assert.equal(await p.locator('#library .entry').count(), data.items.length);
      if (data.activityNote) assert.equal(await p.locator('#choice-note').innerText(), data.activityNote);
      else assert.equal(await p.locator('#scale-help').innerText(), data.responsePrompt);
      assert.equal(await p.locator('#rated-list .entry').count(), 0);
      await p.locator('#quick-session').click();
      await p.locator('#rapid-skip').click();
      const id = await p.locator('#rapid-card').getAttribute('data-id');
      await p.getByRole('button', { name: 'Rate ' + data.scaleLabels[0], exact: true }).click();
      await p.locator('#rapid-rating').getByRole('button', { name: 'Done', exact: true }).click();
      assert.equal(await p.locator('#rated-list .entry').count(), 1);
      assert.equal(await p.locator('#rated-list input:checked').inputValue(), '0');
      assert.equal(await p.locator('#rated-list .entry').getAttribute('data-id'), id);
      assert.match(await p.locator('[data-key=expected] .score').first().innerText(), /%$/);
      if (key === 'fanfiction') {
        await p.locator('#facet').click();
        const fandomSearch = p.getByRole('searchbox', { name: 'Search fandom' });
        for (const label of ['Harry Potter', 'Naruto', 'Worm']) {
          await fandomSearch.fill(label);
          await p.getByRole('checkbox', { name: new RegExp('^' + label + ' ') }).waitFor();
        }
        await p.getByRole('checkbox', { name: /^Worm / }).check();
        await p.locator('#filter-apply').click();
        assert.equal(await p.locator('#library .entry:visible').count(), data.items.length);
        const rankedIds = await p
          .locator('[data-key=expected] .rank')
          .evaluateAll((rows) => rows.map((row) => row.dataset.id));
        assert.ok(rankedIds.length > 0);
        assert.ok(
          rankedIds.every((key) =>
            data.items.find((it) => it.itemId === key).annotations.genres.includes('Worm'),
          ),
        );
      }
    }
    assert.deepEqual(app.errors, []);
  } finally {
    await app.close();
  }
});

test('Steam votes, Metacritic endpoint scores and Amazon edition stars keep separate shelves', async () => {
  const app = await openPage('rating-prediction/', { width: 390, height: 844 });
  const p = app.page;
  try {
    const artwork = JSON.parse(readFileSync(new URL('metacritic-artwork.json', import.meta.url), 'utf8'));
    const imageURLs = new Set(Object.values(artwork).map(record => record.imageUrl));
    await p.route(url => imageURLs.has(url.href), route => route.fulfill({
      contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="2" height="2"/>',
    }));
    await p.locator('#domains [data-key="games"]').click();
    await p.waitForURL(/catalog=metacritic/);
    assert.equal(await choiceValue(p, 'catalog-source'), 'metacritic');
    assert.equal(await p.locator('#catalog-source input').count(), 3);
    await p.getByRole('heading', { name: 'Highest expected' }).waitFor();
    const id = await p.locator('#detail').getAttribute('data-id');
    assert.equal(await p.locator('#detail-image img').getAttribute('src'), artwork[id].imageUrl);
    assert.equal(await p.locator('#detail-image a').first().getAttribute('href'), artwork[id].imageRightsUrl);
    assert.equal(await p.locator('#external').getAttribute('href'), artwork[id].sourceUrl);
    await p.locator('#quick-session').click();
    const quickId = await p.locator('#rapid-card').getAttribute('data-id');
    assert.equal(await p.locator('#rapid-image img').getAttribute('src'), artwork[quickId].imageUrl);
    assert.equal(await p.locator('#rapid-values button').count(), 11);
    assert.equal(await p.locator('#rapid-values [aria-pressed=true]').getAttribute('aria-label'), 'Rate 5');
    await p.keyboard.press('0');
    await p.keyboard.press('t');
    await p.locator('#rapid-rating form button').click();
    const values = () => p.locator('#rated-list input:checked').evaluateAll(inputs => inputs.map(input => input.value).sort());
    assert.deepEqual(await values(), ['0', '10']);
    await p.locator('#comparison .heat').waitFor();
    await choose(p, 'catalog-source', 'games');
    await p.getByRole('heading', { name: 'Chance of thumbs up' }).waitFor();
    assert.deepEqual(await values(), []);
    await choose(p, 'catalog-source', 'amazon-games');
    await p.waitForFunction(() => location.search.includes('catalog=amazon-games'));
    assert.equal(await p.locator('#library .entry').count(), 1184);
    const stars = p.locator('#library .entry').first().getByRole('radio');
    assert.equal(await stars.count(), 5);
    await stars.nth(1).check();
    assert.deepEqual(await values(), ['2']);
    await p.locator('#comparison .heat').waitFor();
    assert.equal(await p.locator('#detail-kind').innerText(), 'Video Game Information');
    assert.match(await p.locator('#external').getAttribute('href'), /^https:\/\/www\.amazon\.com\/dp\//);
    assert.equal(await p.locator('#detail-image figcaption').count(), 0);
    await choose(p, 'catalog-source', 'metacritic');
    await p.getByRole('heading', { name: 'Highest expected' }).waitFor();
    assert.deepEqual(await values(), ['0', '10']);
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('Steam review context moves shared-audience games up without changing the displayed approval', async () => {
  const app = await openPage('rating-prediction/?catalog=games');
  const {page} = app;
  const load = name => JSON.parse(readFileSync(new URL(name + '.json', import.meta.url), 'utf8'));
  const catalog = load('games'), discovery = load('steam-discovery');
  const ids = ['400', '620', '220', '420', '49520', '3240220'];
  const ratings = Object.fromEntries(ids.map(id => [id, 1]));
  const raw = predict(catalog, {ratings}).predictions;
  const ranked = weight => discoveryRanking(catalog, {ratings, volunteered: ids, predictions: raw, weight, discovery}).rows;
  const board = page.locator('.review-context');
  const top = () => board.locator('.rank').evaluateAll(rows => rows.slice(0, 5).map(row => row.dataset.id));
  try {
    await page.locator('#auto').uncheck();
    await page.getByRole('heading', {name:'Chance of thumbs up'}).waitFor();
    const slider = board.getByRole('slider', {name:'Match my picks'});
    assert.equal(await slider.inputValue(), '75');
    for (const id of ids) {
      const title = catalog.items.find(i => i.itemId === id).title;
      await page.locator('#search').fill(title);
      await page.locator('#library .entry[data-id="' + id + '"]').getByRole('radio', {name:'Thumbs up', exact:true}).check();
    }
    await page.locator('#apply').click();
    await board.getByRole('heading', {name:'Recommended for you'}).waitFor();
    const expected = ranked(.75);
    assert.deepEqual(await top(), expected.slice(0, 5).map(p => p.itemId));
    assert.equal(await board.locator('.score').first().innerText(), percent(expected[0].expected));
    assert.ok(expected.slice(0, 5).some(p => p.itemId === '550')); // Left 4 Dead 2
    await slider.press('Home');
    await board.getByRole('heading', {name:'Chance of thumbs up'}).waitFor();
    assert.deepEqual(await top(), raw.slice(0, 5).map(p => p.itemId));
    await slider.press('End');
    assert.deepEqual(await top(), ranked(1).slice(0, 5).map(p => p.itemId));
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('exported Steam ratings keep the sources that order Match my picks', async () => {
  const app = await openPage('rating-prediction/?catalog=games');
  const {page} = app;
  const catalog = JSON.parse(readFileSync(new URL('games.json', import.meta.url), 'utf8'));
  const ids = ['400', '620', '220'];
  const board = page.locator('.review-context');
  const top = () => board.locator('.rank').evaluateAll(rows => rows.slice(0, 5).map(row => row.dataset.id));
  try {
    await page.locator('#auto').uncheck();
    await page.getByRole('heading', {name:'Chance of thumbs up'}).waitFor();
    for (const id of ids) {
      await page.locator('#search').fill(catalog.items.find(i => i.itemId === id).title);
      await page.locator('#library .entry[data-id="' + id + '"]').getByRole('radio', {name:'Thumbs up', exact:true}).check();
    }
    await page.locator('#apply').click();
    await board.getByRole('heading', {name:'Recommended for you'}).waitFor();
    const ordered = await top();
    await page.locator('#exchange summary').click();
    const file = await exportedRatings(page);
    assert.deepEqual(ids.map(id => importRatingEntries(file, catalog).sources[id]), ['volunteered', 'volunteered', 'volunteered']);
    await page.locator('#clear-all').click();
    await page.locator('#apply').click();
    await board.getByRole('heading', {name:'Chance of thumbs up'}).waitFor();
    await page.locator('#rating-file').setInputFiles({ name: 'ratings.csv', mimeType: 'text/csv', buffer: Buffer.from(file) });
    await page.locator('#apply').click();
    await board.getByRole('heading', {name:'Recommended for you'}).waitFor();
    assert.deepEqual(await top(), ordered);
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('a legacy catalog address redirects and Back restores the ratings entered there', async () => {
  const app = await openPage('media-ratings/?catalog=metacritic&from=test#top');
  const page = app.page;
  const active = key => page.locator(`#domains [data-key="${key}"][aria-pressed="true"]`).waitFor();
  try {
    await active('games');
    assert.equal(new URL(page.url()).pathname, '/rating-prediction/');
    assert.ok(page.url().endsWith('?catalog=metacritic&from=test#top'));
    assert.equal(await choiceValue(page, 'catalog-source'), 'metacritic');
    await page.locator('#quick-session').click();
    await page.keyboard.press('5');
    await page.locator('#rapid-rating form button').click();
    await page.locator('#rated-list .entry').first().waitFor();
    await page.locator('#domains [data-key="webfiction"]').click();
    await active('webfiction');
    assert.equal(new URL(page.url()).searchParams.get('catalog'), 'royalroad-kindle');
    assert.ok(page.url().endsWith('&from=test#top'));
    await page.goBack();
    await active('games');
    assert.equal(await choiceValue(page, 'catalog-source'), 'metacritic');
    assert.equal(await page.locator('#rated-list .entry').count(), 1);
    await page.goForward();
    await active('webfiction');
    await page.reload();
    await active('webfiction');
    assert.equal(await page.locator('#rated-list .entry').count(), 0);
    assert.ok(await page.evaluate(() => window['RatingPrediction'] === window['MediaRatings'] && typeof window['RatingPrediction'].submit === 'function'));
    await page.goto(new URL('?catalog=unknown', page.url()).href);
    await active('expanded');
    assert.equal(new URL(page.url()).searchParams.has('catalog'), false);
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('quick rate and selected recommendations share credited artwork and contextual help', async () => {
  const session = await openPage('rating-prediction/');
  const { page } = session;
  try {
    const dialog = page.locator('#about-recommendations');
    const open = page.locator('#about-open');
    await open.click();
    assert.ok(await dialog.isVisible());
    assert.match(await dialog.locator('#context').innerText(), /MovieLens 25M/);
    assert.match(await dialog.locator('#about-model').innerText(), /shared cast/);
    assert.match(await dialog.locator('#dataset-source a').first().innerText(), /MovieLens terms/);
    await page.keyboard.press('Escape');
    assert.ok(await open.evaluate(el => document.activeElement === el));
    assert.equal(await page.locator('.analysis-head #context, .analysis-head #choice-note').count(), 0);
    const glyph = await page.locator('#recommendation-icon').textContent();
    assert.ok(glyph && glyph === await page.locator('#domains [aria-pressed=true] i').textContent());

    // Keep external image availability independent of this navigation and attribution check.
    await page.route(/^https:\/\/(upload|thumb)\.wikimedia\.org\//, route => route.fulfill({
      contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="120"><rect width="80" height="120" fill="#268"/></svg>',
    }));
    await page.locator('#quick-session').click();
    const id = await page.locator('#rapid-card').getAttribute('data-id');
    const quick = page.locator('#rapid-image');
    await quick.waitFor();
    const url = await quick.locator('img').getAttribute('src');
    const credit = await quick.locator('a:has(img)').getAttribute('href');
    await page.keyboard.press('Escape');
    await page.locator('.info-row[data-id="' + id + '"] .rank').click();
    const detail = page.locator('#detail-image');
    await detail.waitFor();
    assert.equal(await detail.locator('img').getAttribute('src'), url);
    assert.equal(await detail.locator('a:has(img)').getAttribute('href'), credit);
    assert.doesNotMatch(await detail.innerText(), /Poster file and rights/);
    const art = await detail.boundingBox(), panel = await page.locator('#detail').boundingBox();
    assert.ok(Math.abs(art.height - panel.height) <= 3, 'poster spans the detail panel');
    await page.locator('#more-metadata summary').click();
    assert.match(await page.locator('#more-metadata').innerText(), /Directors/);
    await page.getByRole('combobox', { name: 'Sort by', exact: true }).selectOption('directors');
    await page.locator('#facet').click();
    await page.locator('#filter-fields summary').getByText('Director', { exact: true }).click();
    await page.getByRole('searchbox', { name: 'Search director' }).fill('Steven Spielberg');
    const director = page.locator('#filter-fields').getByRole('checkbox', { name: /^Steven Spielberg / });
    await director.check();
    await page.locator('#filter-apply').click();
    assert.ok(await page.locator('[data-key=expected] .rank').count() < 500);
    assert.equal(await page.locator('#library .entry:visible').count(), 500);
    assert.deepEqual(session.errors, []);
  } finally { await session.close(); }
});

test('Royal Road Kindle editions have a separate whole-star shelf, serial links and co-rating evidence', async () => {
  const app = await openPage('rating-prediction/?catalog=royalroad-kindle');
  const { page } = app;
  const catalog = JSON.parse(readFileSync(new URL('royalroad-kindle.json', import.meta.url), 'utf8'));
  try {
    await page.locator('#domains [data-key=webfiction][aria-pressed=true]').waitFor();
    assert.equal(await choiceValue(page, 'catalog-source'), 'royalroad-kindle');
    assert.equal(await page.locator('#library .entry').count(), catalog.items.length);
    const first = page.locator('[data-key=expected] .rank').first();
    await first.click();
    const id = await first.getAttribute('data-id');
    const ann = catalog.items.find(it => it.itemId === id).annotations;
    assert.equal(await page.locator('#item-links').getByRole('link', { name: /^Royal Road/ }).getAttribute('href'), ann.royalRoadUrl);
    assert.equal(await page.locator('#external').getAttribute('href'), ann.sourceUrl);
    await page.locator('#quick-session').click();
    const quick = page.locator('#rapid-rating');
    assert.equal(await quick.locator('#rapid-values button').count(), 5);
    assert.match(await quick.getByRole('link', { name: /^Royal Road/ }).getAttribute('href'), /^https:\/\/www\.royalroad\.com\/fiction\/\d+$/);
    await quick.getByRole('button', { name: 'Rate 4 ★', exact: true }).click();
    await quick.locator('form button').click();
    await page.locator('#rated-list .entry').waitFor();
    await page.locator('#comparison select').waitFor();
    assert.equal(await page.locator('#axes .axis-row').count(), preferenceFingerprint(catalog).displayAxes.length);
    await choose(page, 'catalog-source', 'webfiction');
    await page.waitForURL(/catalog=webfiction/);
    assert.equal(await page.locator('#rated-list .entry').count(), 0);
    await page.goBack();
    await page.locator('#rated-list .entry').waitFor();
    assert.equal(await choiceValue(page, 'catalog-source'), 'royalroad-kindle');
    const volume = catalog.items.find(it => it.annotations.releaseOrder === 2);
    await page.locator('#library .entry[data-id="' + volume.itemId + '"] .entry-title').click();
    assert.equal(await page.locator('#external').getAttribute('href'), volume.annotations.sourceUrl);
    assert.equal(await page.locator('#item-links').getByRole('link', { name: /^Royal Road/ }).getAttribute('href'),
      volume.annotations.royalRoadUrl);
    await page.locator('#more-metadata summary').click();
    assert.match(await page.locator('#more-metadata dl').innerText(), /volume 2/);
    await page.locator('#facet').click();
    await page.locator('#filter-fields summary').filter({ hasText: /^Volume$/ }).click();
    await page.locator('#filter-fields').getByRole('checkbox', { name: /^Volume 2 / }).check();
    await page.locator('#filter-apply').click();
    const seconds = new Set(catalog.items.filter(it => it.annotations.releaseOrder === 2).map(it => it.itemId));
    const visible = await page.locator('#boards [data-key=expected] .rank').evaluateAll(
      rows => rows.map(row => row.getAttribute('data-id')));
    assert.ok(visible.length > 0 && visible.every(id => seconds.has(id)));
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('either ratings shelf opens item information and predicts a rated title from the other answers', async () => {
  const app = await openPage('rating-prediction/?catalog=games');
  const { page } = app;
  const catalog = JSON.parse(readFileSync(new URL('games.json', import.meta.url), 'utf8'));
  const portal = catalog.items.find(i => i.itemId === '400');
  try {
    const shelf = (id) => page.locator(`#library .entry[data-id="${id}"]`);
    let evidenceRequests = 0;
    await page.route('**/games-evidence.bin.gz', route =>
      ++evidenceRequests === 1 ? route.abort('connectionreset') : route.continue());
    await page.route('**/steam/**/header*.jpg*', route => route.fulfill({
      contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="460" height="215"></svg>',
    }));
    await page.reload();
    await page.locator('#search').fill('Portal');
    await shelf('400').getByRole('button', { name: 'Portal', exact: true }).press('Enter');
    assert.equal(await page.locator('#detail-kind').innerText(), 'Video Game Information');
    assert.equal(await page.locator('#detail-title').innerText(), 'Portal');
    assert.equal(await page.locator('#detail-image figcaption').count(), 0);
    assert.equal(await page.locator('#external').getAttribute('href'), portal.annotations.sourceUrl);
    await shelf('620').getByRole('radio', { name: 'Thumbs up', exact: true }).check();
    await shelf('400').getByRole('radio', { name: 'Thumbs down', exact: true }).check();
    await page.locator('#rated-list').getByRole('button', { name: 'Portal', exact: true }).click();
    const expected = predict(catalog, { ratings: { '620': 1 } }).predictions.find(p => p.itemId === '400');
    const metrics = page.locator('#metrics');
    assert.match(await metrics.innerText(), /Your rating\s+Thumbs down/);
    assert.equal(await metrics.getByText('From your other answers').locator('..').locator('dd').innerText(), (expected.expected * 100).toFixed(1) + '%');
    assert.match(await page.locator('#record-count').innerText(), /Steam reviews/);
    assert.equal(await page.locator('#comparison select').inputValue(), '620');
    assert.equal(evidenceRequests, 2);

    await page.locator('#facet').click();
    const min = page.getByRole('spinbutton', { name: 'Minimum review count' });
    const max = page.getByRole('spinbutton', { name: 'Maximum review count' });
    await min.fill('10000'); await max.fill('9999');
    assert.ok(await page.locator('#filter-apply').isDisabled());
    await max.fill('15000');
    await page.locator('#filter-apply').click();
    assert.equal(await page.locator('#detail-title').innerText(), 'Portal');
    const eligible = catalog.items.filter(it => it.annotations.ratingCount >= 10000 && it.annotations.ratingCount <= 15000);
    assert.equal(await page.locator('[data-key=expected] .rank').count(), eligible.length);
    assert.ok(await shelf('400').isVisible());
    await page.locator('#facet').click(); await page.locator('#filter-rating-items').check(); await page.locator('#filter-apply').click();
    assert.ok(await shelf('400').isHidden());
    await page.locator('#rated-list').getByRole('button', { name: 'Portal', exact: true }).press('Enter');
    assert.equal(await page.locator('#detail-title').innerText(), 'Portal');
    assert.ok(await page.locator('#detail-title').evaluate(e => e === document.activeElement));
    assert.equal(await page.locator('#rated-list .entry').count(), 2);
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('the recommendation scatterplot and held-out rating list open the corresponding item', async () => {
  const app = await openPage('rating-prediction/?catalog=metacritic', { width: 390, height: 844 });
  const p = app.page;
  try {
    const toggle = p.getByRole('button', { name: 'Scatterplot', exact: true });
    await toggle.click();
    const plot = p.locator('.recommendation-plot'),
      canvas = plot.locator('canvas');
    const entries = p.locator('#library .entry');
    await entries.nth(0).getByRole('radio').last().check();
    await entries.nth(1).getByRole('radio').first().check();
    assert.match(await plot.locator('.plot-meta').innerText(), /178 unrated/);
    await canvas.focus();
    await canvas.press('End');
    await canvas.press('Enter');
    assert.equal(
      await plot.locator('.plot-readout strong').innerText(),
      await p.locator('#detail-title').innerText(),
    );
    await plot.locator('select').selectOption('rank');
    await canvas.scrollIntoViewIfNeeded();
    const point = await plot.locator('.hover-marker').boundingBox();
    await p.mouse.move(point.x + point.width / 2, point.y + point.height / 2);
    assert.ok(await plot.locator('.plot-tip').isVisible());
    const clicked = await plot.locator('.plot-tip strong').innerText();
    await p.mouse.click(point.x + point.width / 2, point.y + point.height / 2);
    assert.equal(await p.locator('#detail-title').innerText(), clicked);
    const surprises = p.locator('#rating-surprises');
    await surprises.scrollIntoViewIfNeeded();
    await surprises.locator('li').first().waitFor();
    assert.equal(await surprises.locator('li').count(), 2);
    await surprises.locator('select').selectOption('probability');
    const rated = await surprises.locator('li strong').first().innerText();
    await surprises.locator('li button').first().click();
    assert.equal(await p.locator('#detail-title').innerText(), rated);
    await toggle.click();
    assert.equal(await p.locator('#boards .board').count(), 6);
    assert.deepEqual(app.errors, []);
  } finally {
    await app.close();
  }
});

test('fanfiction opens whole stars and keeps graded editions and kudos on separate shelves', async () => {
  const session = await openPage('rating-prediction/', { width: 390, height: 844 });
  const p = session.page;
  const read = key => JSON.parse(readFileSync(new URL(key + '.json', import.meta.url), 'utf8'));
  try {
    const data = read('goodreads-fanfiction');
    await p.locator('#domains [data-key=fanfiction]').click();
    await p.getByRole('heading', { name: 'Fanfiction preference fingerprint' }).waitFor();
    assert.equal(await choiceValue(p, 'catalog-source'), 'goodreads-fanfiction');
    assert.equal(await p.locator('#library .entry').count(), data.items.length);
    for (const [host, text] of [['archiveofourown.org', 'AO3'], ['www.fanfiction.net', 'FanFiction.net']]) {
      const item = data.items.find(it => new URL(it.annotations.storyUrl).hostname === host);
      await p.locator('#library .entry[data-id="' + item.itemId + '"] .entry-title').click();
      assert.equal(await p.locator('#external').getAttribute('href'), item.annotations.sourceUrl);
      assert.equal(await p.locator('#item-links').getByRole('link', { name: text + ' ↗', exact: true }).getAttribute('href'), item.annotations.storyUrl);
    }
    await p.locator('#quick-session').click();
    const choice = await p.locator('#rapid-card').getAttribute('data-id');
    const story = data.items.find(it => it.itemId === choice).annotations.storyUrl;
    assert.equal(await p.locator('#rapid-article a').last().getAttribute('href'), story);
    await p.getByRole('button', { name: 'Rate 3 ★', exact: true }).click();
    await p.locator('#rapid-rating form button').click();
    await p.locator('#rated-list .entry').waitFor();
    assert.equal(await p.locator('#comparison .evidence-note').innerText(), data.observationsNote);
    await choose(p, 'catalog-source', 'kindle-worlds');
    await p.waitForFunction(n => document.querySelector('#context').textContent.startsWith(n), read('kindle-worlds').name);
    assert.equal(await p.locator('#rated-list .entry').count(), 0);
    await p.locator('#quick-session').click();
    await p.getByRole('button', { name: 'Rate 4 ★', exact: true }).click();
    await p.locator('#rapid-rating form button').click();
    await p.locator('#comparison .heat').waitFor();
    await choose(p, 'catalog-source', 'fanfiction');
    await p.getByRole('heading', { name: 'Chance of kudos' }).waitFor();
    assert.equal(await p.locator('#rated-list .entry').count(), 0);
    await choose(p, 'catalog-source', 'goodreads-fanfiction');
    await p.locator('#rated-list .entry').waitFor();
    assert.deepEqual(session.errors, []);
  } finally { await session.close(); }
});
