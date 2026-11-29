import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import {
  counts, expectIncluded, expectIncludedNot, faceCount, settledCounts,
} from './counts.js';
import { translated, withoutPack } from './registry.js';
import { parseTable, serialize } from '../core/csv.js';

const STUDIO = '/customize.html?target=zh-Hans&source=en';

/**
 * The settings field with this heading.
 *
 * By its *title*, not by `hasText` over the whole field. A panel field concatenates
 * the captions of every glyph in it, with no separator, so a substring filter reads
 * across the joins between them -- and `hasText` is case-insensitive on top of that.
 * "Tab colour" followed by "Strip" is `colourStrip`, which matched a filter looking
 * for the Colours field and handed back the Header / footer one instead. The
 * captions either side of that join are both correct and either may change again.
 * @param {import('@playwright/test').Page} page @param {string} title
 */
const field = (page, title) => page.locator('.panel-field')
  .filter({ has: page.locator('.panel-field-title', { hasText: title }) }).first();

test.describe('studio', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.clear());
  });

  test('solves the reference sheet and shows three panels', async ({ page }) => {
    /** @type {string[]} */ const failures = [];
    page.on('pageerror', (e) => failures.push(e.message));
    await page.goto(STUDIO);

    await expect(page.locator('.face.focused')).toBeVisible();
    const faces = await faceCount(page);
    await expect(page.locator('.studio > section')).toHaveCount(3);
    // Every face is reachable from the thumbnail strip.
    await expect(page.locator('.face-strip .face')).toHaveCount(faces);
    expect(failures).toEqual([]);
  });

  test('a face grid and a focused face swap places', async ({ page }) => {
    await page.goto(STUDIO);
    const faces = await faceCount(page);
    await expect(page.locator('.face.focused')).toHaveCount(1);
    await page.locator('.face-strip .face-all').click();
    await expect(page.locator('.face-grid .face')).toHaveCount(faces);
    await expect(page.locator('.face.focused')).toHaveCount(0);
    await page.locator('.face-grid .face').nth(2).click();
    await expect(page.locator('.face.focused')).toHaveCount(1);
    await expect(page.locator('.face-strip .face.current')).toHaveCount(1);
  });

  test('face navigation reuses thumbnails and an immediate export includes the last edit', async ({ page }) => {
    await page.goto('/customize.html?target=es&source=en');
    const thumbs = page.locator('.face-strip .face');
    await expect(thumbs.nth(1)).toBeVisible();
    const first = await thumbs.first().elementHandle();
    await thumbs.nth(1).click();
    await expect(thumbs.nth(1)).toHaveAttribute('aria-current', 'true');
    expect(await first.evaluate(node => node === document.querySelector('.face-strip .face'))).toBe(true);

    const download = page.waitForEvent('download');
    await page.evaluate(() => {
      document.getElementById('all-off').click();
      document.getElementById('pdf').click();
    });
    const pdf = await PDFDocument.load(await readFile(await (await download).path()));
    expect(pdf.getPageCount()).toBe(1);
    await expect(page.locator('#counts')).toContainText('0 of');
  });

  test('clicking a row on the page finds it in the content list', async ({ page }) => {
    await page.goto(STUDIO);
    await expect(page.locator('.face.focused')).toBeVisible();
    await page.locator('.face.focused .hit').nth(3).click();
    await expect(page.locator('.items li.flash')).toHaveCount(1);
  });

  test('turning a section off re-solves with fewer items', async ({ page }) => {
    await page.goto(STUDIO);
    const all = await counts(page);
    expect(all.included).toBeGreaterThan(0);

    await page.locator('.tree summary input[type=checkbox]').first().uncheck();
    const fewer = await expectIncludedNot(page, all.included);
    expect(fewer.included).toBeLessThan(all.included);
    expect(fewer.total).toBe(all.total);

    await page.locator('.tree summary input[type=checkbox]').first().check();
    await expectIncluded(page, all.included);
  });

  test('a small card takes more faces instead of failing', async ({ page }) => {
    await page.goto(STUDIO);
    const faces = await faceCount(page);
    await expect(page.locator('.face-strip .face')).toHaveCount(faces);
    await page.getByRole('radio', { name: 'Credit card' }).click();
    // Auto takes more pairs rather than reporting an error, and says how many.
    // Counting elements rather than matching "4 faces", which "14 faces" contains.
    await expect.poll(() => page.locator('.face-strip .face').count()).toBeGreaterThan(4);
    await expect(page.locator('#warnings li.error')).toHaveCount(0);
    await expect(page.locator('.face.focused')).toBeVisible();
    await expect(page.getByRole('radiogroup', { name: 'Faces' })
      .getByRole('radio', { name: /^Auto/ })).toContainText('·');
  });

  test('a pinned face count that cannot hold the content fails loudly, once', async ({ page }) => {
    await page.goto(STUDIO);
    await expect(page.locator('.face.focused')).toBeVisible();
    await page.getByRole('radio', { name: 'Credit card' }).click();
    await page.getByRole('radiogroup', { name: 'Faces' })
      .getByRole('radio', { name: '2', exact: true }).click();
    await expect(page.locator('#status')).toContainText('nothing to lay out');
    // One message in the reader's terms, not that plus the breaker's internals -- said
    // in a dialog that waits, because the reader has a decision to make, and kept in
    // the record behind the menu.
    const said = page.locator('dialog.warning-dialog:modal');
    await expect(said.locator('li.error')).toHaveCount(1);
    await expect(said.locator('li.error')).toContainText('will not fit');
    await expect(page.locator('#warnings li.error')).toHaveCount(0);
    await said.locator('.speaker-close').click();
    await expect(said).toHaveCount(0);
    await expect(page.locator('#warnings li.error')).toHaveCount(1);
    await expect(page.locator('#warnings li.error')).toContainText('will not fit');
  });

  test('an unfittable sheet offers fixes that actually fix it', async ({ page }) => {
    await page.goto(STUDIO);
    await expect(page.locator('.face.focused')).toBeVisible();
    await page.getByRole('radio', { name: 'A6' }).click();
    await page.getByRole('radiogroup', { name: 'Faces' })
      .getByRole('radio', { name: '2', exact: true }).click();
    await expect(page.locator('#status')).toContainText('nothing to lay out');

    // Offered in the dialog that says it, which waits for the decision.
    const fix = page.locator('dialog.warning-dialog:modal button.fix').first();
    await expect(fix).toContainText('faces instead of 2');
    await fix.click();

    // The remedy was verified before being offered, so it has to clear the error.
    await expect(page.locator('#warnings li.error')).toHaveCount(0);
    await expect(page.locator('.face.focused')).toBeVisible();
  });

  test('a warning that asks nothing is said once, then kept behind the menu', async ({ page }) => {
    // It used to sit at the head of the content panel for as long as it held. Now it
    // is said in a dialog that leaves on its own -- into the bars, which count it --
    // and a re-solve that says the same thing does not say it again.
    await page.goto('/customize.html?target=ru&source=en');
    const said = page.locator('dialog.warning-dialog');
    await expect(said).toBeVisible();
    await expect(said).toContainText('Margins were widened');
    // Not modal: nothing was asked, so nothing is blocked.
    await expect(page.locator('dialog.warning-dialog:modal')).toHaveCount(0);
    await expect(said).toHaveCount(0, { timeout: 5_000 });
    await expect(page.locator('#site-menu')).toHaveAttribute('data-warnings', /^\d+$/);
    await expect(page.locator('#warnings li').filter({ hasText: 'Margins were widened' })).toHaveCount(1);

    const before = await counts(page);
    await page.locator('.tree summary input[type=checkbox]').first().uncheck();
    await expectIncludedNot(page, before.included);
    await expect(said).toHaveCount(0);

    // The bars open the settings, and the record is in them.
    await page.locator('#site-menu').click();
    const record = page.locator('dialog.site-settings #warnings-menu');
    await record.locator('summary').click();
    await expect(record.locator('li').filter({ hasText: 'Margins were widened' })).toBeVisible();
  });

  test('a section keeps a format of its own, and one press puts every section back', async ({ page }) => {
    // The number line fits two to a column where a phrase needs the whole width, so a
    // section can set how many of its items stand side by side -- and the entry layout
    // and the divider with it -- apart from the card.
    await page.goto(STUDIO);
    await expect(page.locator('.face.focused')).toBeVisible();
    const reset = page.locator('#reset-formats');
    await expect(reset).toBeDisabled();
    const numbers = page.locator('.tree summary').filter({ hasText: 'Numbers + money' })
      .getByRole('button', { name: /^Format for/ });
    await numbers.click();
    const dialog = page.locator('dialog.section-format');
    await expect(dialog.getByRole('radiogroup', { name: 'How each entry is laid out' })
      .getByRole('radio', { name: 'As the card' })).toHaveAttribute('aria-checked', 'true');
    await dialog.getByRole('radiogroup', { name: 'Columns' }).getByRole('radio', { name: '2', exact: true }).click();
    await dialog.locator('.speaker-close').click();
    await expect(numbers).toHaveClass(/own/);
    await expect(reset).toBeEnabled();

    // Two numbers to a line on the card: side by side, so rows share a top.
    await page.locator('.tree li[data-concept^="numbers-money."] label').first().click();
    const hits = page.locator('.face.focused .hit[data-concept^="numbers-money."]');
    await expect.poll(() => hits.count()).toBeGreaterThan(2);
    const tops = await hits.evaluateAll((all) => all.map((b) => /** @type {HTMLElement} */ (b).style.top));
    expect(new Set(tops).size).toBeLessThan(tops.length);

    await reset.click();
    await expect(numbers).not.toHaveClass(/own/);
    await expect(reset).toBeDisabled();
  });

  test('a section\'s rows are dragged into order, on the card as in the list', async ({ page }) => {
    await page.goto(STUDIO);
    await expect(page.locator('.face.focused')).toBeVisible();
    const section = page.locator('#tree > li').filter({ has: page.locator('summary', { hasText: 'Social + basics' }) });
    const rows = section.locator('.items > li');
    const order = () => rows.evaluateAll((all) => all.map((li) => /** @type {HTMLElement} */ (li).dataset.concept));
    const before = await order();
    const drag = async (/** @type {number} */ from, /** @type {number} */ to) => {
      const a = await rows.nth(from).boundingBox();
      const b = await rows.nth(to).boundingBox();
      if (!a || !b) throw new Error('rows not laid out');
      await page.mouse.move(a.x + 30, a.y + a.height / 2);
      await page.mouse.down();
      await page.mouse.move(b.x + 30, b.y + b.height * 0.75, { steps: 10 });
      await page.mouse.up();
    };

    // Escape puts it back as it was.
    await section.getByRole('button', { name: /in order/ }).click();
    await expect(section.locator('.tree-arrange-bar')).toBeVisible();
    await drag(0, 2);
    expect((await order())[0]).not.toBe(before[0]);
    await page.keyboard.press('Escape');
    await expect(section.locator('.tree-arrange-bar')).toHaveCount(0);
    expect(await order()).toEqual(before);

    // Done keeps it, and the card follows: its first row of the section is the list's.
    await section.getByRole('button', { name: /in order/ }).click();
    await drag(0, 2);
    await section.getByRole('button', { name: 'Done' }).click();
    const after = await order();
    expect(after[2]).toBe(before[0]);
    await expect(page.locator('.face.focused .hit[data-concept^="social-basics."]').first())
      .toHaveAttribute('data-concept', after[0]);
    // And it holds through a re-solve.
    const { included } = await counts(page);
    await page.locator('.tree summary input[type=checkbox]').nth(1).uncheck();
    await expectIncludedNot(page, included);
    expect(await order()).toEqual(after);
  });

  test('balancing is refused, with a reason, while the sheet does not fit', async ({ page }) => {
    await page.goto(STUDIO);
    await expect(page.locator('.face.focused')).toBeVisible();
    await page.getByRole('radio', { name: 'Credit card' }).click();
    await page.getByRole('radiogroup', { name: 'Faces' })
      .getByRole('radio', { name: '2', exact: true }).click();
    await expect(page.locator('#status')).toContainText('nothing to lay out');
    // The warning waits for a decision; declining it sends it to the menu.
    await page.locator('dialog.warning-dialog:modal .speaker-close').click();
    await expect(page.locator('dialog.warning-dialog')).toHaveCount(0);
    await page.locator('#balance').click();
    await expect(page.locator('#diff p')).toContainText('does not fit yet');
  });

  test('auto reports the face count it settled on', async ({ page }) => {
    await page.goto(STUDIO);
    const faces = await faceCount(page);
    const auto = page.getByRole('radiogroup', { name: 'Faces' })
      .getByRole('radio', { name: /^Auto/ });
    await expect(auto).toHaveAttribute('aria-checked', 'true');
    // The point is that Auto reports what it resolved to, not that it resolved to
    // any particular number -- the count follows the content.
    await expect(auto).toContainText(String(faces));

    // Bigger type needs more of them, and auto says so.
    await page.getByRole('radio', { name: 'X-large' }).click();
    await expect.poll(async () => faceCount(page), { timeout: 120_000 })
      .toBeGreaterThan(faces);
    await expect(page.locator('#warnings li.error')).toHaveCount(0);
  });

  test('Custom opens on the preset just chosen, not on the value before it', async ({ page }) => {
    // Choosing a preset left the Custom field on the earlier number, so opening it
    // after 600 then 150 showed 600, and a step from there jumped back up.
    await page.goto(STUDIO);
    await expect(page.locator('.face.focused')).toBeVisible();
    const png = field(page, 'PNG resolution');
    await png.getByRole('radio', { name: 'Photo', exact: true }).click();
    await png.getByRole('radio', { name: 'Screen', exact: true }).click();
    await png.getByRole('radio', { name: 'Custom', exact: true }).click();
    await expect(png.locator('.numeric-box')).toHaveValue('150');
    await expect(png.locator('input[type=range]')).toHaveValue('150');
  });

  test('balancing proposes reasoned additions and applying them adds items', async ({ page }) => {
    await page.goto(STUDIO);
    await expect(page.locator('.face.focused')).toBeVisible();
    await page.getByRole('radio', { name: 'Small' }).click();
    // Whatever it settles on, it must have settled: the balance panel refuses to
    // propose anything while the sheet does not fit.
    await expect(page.locator('#status')).toHaveText(/Faces: \d+ · type \d/, { timeout: 90_000 });
    await expect(page.locator('#warnings li.error')).toHaveCount(0);

    const full = await counts(page);
    // Fixture setup still uses each checkbox's click/change handlers, but one
    // browser task lets the debounce coalesce the changes into a single solve.
    await page.locator('.items input[type=checkbox]').evaluateAll((boxes) => {
      for (let i = 0; i < boxes.length; i += 3) boxes[i].click();
    });
    const { included: before } = await settledCounts(page);
    expect(before).toBeLessThan(full.included);
    await page.locator('#balance').click();
    await expect(page.locator('#diff')).toBeVisible();
    await expect(page.locator('#diff p')).toContainText('whitespace');
    // Each proposal has to say what it costs and why it was chosen.
    await expect(page.locator('#diff li').first()).toContainText('pt;');

    await page.locator('#diff button.primary').click();
    await expect(page.locator('#diff')).toBeHidden();
    // Applying schedules a debounced re-solve; wait for the count to actually move.
    await expect(page.locator('#counts')).not.toContainText(`${before} of`);
    const { included: after } = await settledCounts(page);
    expect(after).toBeGreaterThan(before);
  });

  test('exports a vector PDF, and card-splitting doubles the pages', async ({ page }) => {
    await page.goto(STUDIO);
    await expect(page.locator('.face.focused')).toBeVisible();

    const sheet = page.waitForEvent('download');
    await page.locator('#pdf').click();
    expect((await sheet).suggestedFilename()).toBe('chinese-simplified-pocket-guide.pdf');

    await page.getByRole('radio', { name: 'Cut', exact: true }).click();
    await expect(page.locator('.panel-note').filter({ hasText: 'down the middle' }))
      .toContainText('four double-sided cards');
    const cards = page.waitForEvent('download');
    await page.locator('#pdf').click();
    expect((await cards).suggestedFilename()).toBe('chinese-simplified-pocket-guide-cards.pdf');
  });

  test('finishing and the printer flip are two settings, and folding is one of them',
    async ({ page }) => {
      await page.goto(STUDIO);
      await expect(page.locator('.face.focused')).toBeVisible();
      const finish = field(page, 'Finishing');
      const flip = field(page, 'Printer flip');

      // **The axis is meaningless until there is something to cut or fold**, so it is
      // not offered until then. It used to be folded into the finish control as
      // "cut short-edge" / "cut long-edge", which read as though the flip belonged to
      // cutting rather than to the reader's printer -- and left nowhere to say it for
      // a fold.
      await expect(finish).toBeVisible();
      await expect(flip).toBeHidden();

      await page.getByRole('radio', { name: 'Fold', exact: true }).click();
      await expect(flip).toBeVisible();
      await expect(page.locator('.panel-note').filter({ hasText: 'read 1-2-3-4' }))
        .toBeVisible();

      // A fold keeps the sheet whole, so the canvas shows the same number of pages
      // rather than twice as many -- and says which page is where, because they are
      // deliberately out of reading order. No duplex overlay: it pairs each face with
      // the next, which is a card's two sides after a cut but one sheet's two sides
      // after a fold, so overlaying them would claim a pairing the printer will not
      // make.
      await expect(page.locator('#face-area .small.muted').first())
        .toContainText('pages 4 and 1 on the front');
      await expect(page.locator('#face-area .duplex')).toHaveCount(0);

      const folded = page.waitForEvent('download');
      await page.locator('#pdf').click();
      expect((await folded).suggestedFilename())
        .toBe('chinese-simplified-pocket-guide-fold.pdf');

      // And the axis survives switching finish, since it describes the printer and
      // not the operation.
      await page.getByRole('radio', { name: 'Long edge' }).click();
      await page.getByRole('radio', { name: 'Cut', exact: true }).click();
      await expect(flip).toBeVisible();
      await expect(page.getByRole('radio', { name: 'Long edge' })).toBeChecked();
    });

  test('the phone card and the top priority step make one face, with nothing to cut', async ({ page }) => {
    await page.goto(STUDIO);
    await expect(page.locator('.face.focused')).toBeVisible();
    // Paper has a back, so the finishing control is there to begin with.
    const finish = field(page, 'Finishing');
    await expect(finish).toBeVisible();

    await page.getByRole('radio', { name: 'Phone screen' }).click();
    // A screen is neither cut nor folded and has no back: the whole field goes,
    // rather than offering an operation with no meaning.
    await expect(finish).toBeHidden();

    // The whole corpus needs many wallpapers; the top priority step needs one.
    await expect(page.locator('#status')).toHaveText(/Faces: \d+ ·/, { timeout: 120_000 });
    const priorityField = field(page, 'Priority');
    await priorityField.getByRole('radio', { name: 'Minimum' }).click();
    await expect(page.locator('#status')).toHaveText(/^Faces: 1 ·/, { timeout: 120_000 });
    // One face means one image and no thumbnail strip to choose between them.
    await expect(page.locator('#face-area .face')).toHaveCount(1);
    await expect(page.locator('.face-strip')).toHaveCount(0);
    await expect(page.locator('#warnings li.error')).toHaveCount(0);

    // Trimming took phrases away rather than only rescaling them.
    const included = await counts(page);
    await priorityField.getByRole('radio', { name: 'Everything' }).click();
    const all = await expectIncludedNot(page, included.included);
    expect(all.included).toBeGreaterThan(included.included);
  });

  test('a passport is one card, closed or open', async ({ page }) => {
    // It was two cards in the ladder. Open is the closed card as a bifold -- two
    // covers side by side, folded down the spine -- so it is a position under the one
    // card, shown only when that card is chosen.
    await page.goto(STUDIO);
    await expect(page.locator('.face.focused')).toBeVisible();
    const card = page.getByRole('radiogroup', { name: 'Card size' });
    await expect(card.getByRole('radio', { name: /^Passport/ })).toHaveCount(1);
    const sub = page.getByRole('radiogroup', { name: 'Passport' });
    await expect(sub).toBeHidden();
    await card.getByRole('radio', { name: 'Passport', exact: true }).click();
    await expect(sub).toBeVisible();
    await sub.getByRole('radio', { name: 'Passport, open' }).click();
    await expect.poll(() => page.locator('.face.focused svg').getAttribute('width')).toBe('498.9pt');
    await expect(page.getByRole('radiogroup', { name: 'Fold' }).getByRole('radio', { name: 'Bifold' }))
      .toHaveAttribute('aria-checked', 'true');
  });

  test('a fold chosen before the solve catches up folds the card just chosen', async ({ page }) => {
    // The solve is debounced; on a stopped clock both choices land before it runs.
    await page.clock.install();
    await page.goto(STUDIO);
    await expect(page.locator('.face.focused')).toBeVisible();
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
    await page.getByRole('radiogroup', { name: 'Card size' }).getByRole('radio', { name: /^6×4in/ }).click();
    await page.getByRole('radiogroup', { name: 'Fold' }).getByRole('radio', { name: 'Bifold' }).click();
    await page.clock.resume();
    // 6×4in folded is 12×4in (864 × 288pt) in six columns, not the 7×5in card folded.
    await expect.poll(() => page.locator('.face.focused svg').getAttribute('width')).toBe('864pt');
    await expect(page.locator('.face.focused svg')).toHaveAttribute('height', '288pt');
    await expect(page.getByRole('radiogroup', { name: 'Card size' }).getByRole('radio', { name: /^6×4in/ }))
      .toHaveAttribute('aria-checked', 'true');
  });

  test('a CSV round trip merges by concept_id instead of duplicating', async ({ page }) => {
    await page.goto(STUDIO);
    const before = await counts(page);

    const out = page.waitForEvent('download');
    await page.locator('#csv-out').click();
    const csv = await (await out).createReadStream();
    let text = '';
    for await (const chunk of csv) text += chunk;

    // Change one gloss and re-import; the count must not move.
    const edited = text.replace('Hello', 'Hi there');
    page.once('dialog', (d) => d.accept());
    await page.locator('#csv-file').setInputFiles({
      name: 'edited.csv', mimeType: 'text/csv', buffer: Buffer.from(edited, 'utf8'),
    });
    await expectIncluded(page, before.included);
    await expect(page.locator('.items li', { hasText: 'Hi there' })).toHaveCount(1);
  });

  test('importing into a hidden section enables only imported and explicitly selected rows', async ({ page }) => {
    await page.goto(STUDIO);
    await expect(page.locator('.face.focused')).toBeVisible();
    const section = page.locator('.tree details').first();
    await section.evaluate((node) => { node.open = true; });
    const picked = section.locator('.items input[type=checkbox]').first();
    const pickedId = await picked.locator('xpath=ancestor::li[@data-concept]').getAttribute('data-concept');
    await picked.uncheck();
    await settledCounts(page);
    await picked.check();
    await settledCounts(page);
    await section.locator('summary input[type=checkbox]').uncheck();
    await settledCounts(page);
    const csv = 'concept_id,section_id,template,include,target_text,romanization,ipa,gloss,respell,importance,notes\n'
      + 'custom.hidden,social-basics,entry,yes,HIDDEN-IMPORT,,,Hidden import,,1,custom\n';
    page.once('dialog', (dialog) => dialog.accept());
    await page.locator('#csv-file').setInputFiles({ name: 'hidden.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    await expect(page.locator('.items li[data-concept="custom.hidden"] input[type=checkbox]')).toBeChecked();
    const checkedIds = await section.locator('.items li').evaluateAll((rows) => rows
      .filter((row) => row.querySelector('input[type=checkbox]').checked)
      .map((row) => row.getAttribute('data-concept')));
    expect(checkedIds.sort()).toEqual([pickedId, 'custom.hidden'].sort());
  });

  test('imported exclusions can be checked back on and custom exports honor item and section toggles', async ({ page }) => {
    await page.goto(STUDIO);
    await expect(page.locator('.face.focused')).toBeVisible();
    const csv = 'concept_id,section_id,template,include,target_text,romanization,ipa,gloss,respell,importance,notes\n'
      + 'custom.inclusion,social-basics,entry,no,INCLUSION-PROBE,,,Inclusion probe,,1,custom\n';
    page.once('dialog', (dialog) => dialog.accept());
    await page.locator('#csv-file').setInputFiles({ name: 'inclusion.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
    const row = page.locator('.items li[data-concept="custom.inclusion"]');
    const checkbox = row.locator('input[type=checkbox]');
    await expect(checkbox).not.toBeChecked();
    await row.locator('xpath=ancestor::details').evaluate((node) => { node.open = true; });
    await checkbox.check();
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('plg.edits.zh-Hans__en'))
      .overrides['custom.inclusion'].include)).toBe(true);
    await expect(page.locator('#face-area')).toContainText('Inclusion probe');

    const exportedInclude = async () => {
      const pending = page.waitForEvent('download');
      await page.locator('#csv-out').click();
      const stream = await (await pending).createReadStream();
      let text = '';
      for await (const chunk of stream) text += chunk;
      return text.split('\n').find((line) => line.startsWith('custom.inclusion,')).split(',')[3];
    };
    await checkbox.uncheck();
    await settledCounts(page);
    expect(await exportedInclude()).toBe('no');
    await checkbox.check();
    await settledCounts(page);
    await row.locator('xpath=ancestor::details').locator('summary input[type=checkbox]').uncheck();
    await settledCounts(page);
    expect(await exportedInclude()).toBe('no');
  });
});

// Registry `status` is editorial intent; only rows on file decide what is offered.
// A language registered with none produced fifteen 404s and a blank sheet that said
// nothing about why. Which languages those are comes from the registry rather than a
// list here, because the list was wrong within a day of being written twice over --
// first Spanish, then Portuguese, each named as untranslated and then translated.
test('Custom takes a card size and a palette of your own', async ({ page }) => {
  await page.goto(STUDIO);
  await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });
  const before = await faceCount(page);

  // Card: the boxes stay shut until Custom is chosen, then they drive the geometry.
  const cardField = field(page, 'Card');
  await expect(cardField.locator('.numeric-custom')).toBeHidden();
  await cardField.getByRole('radio', { name: 'Custom' }).click();
  const boxes = cardField.locator('.numeric-box');
  await expect(cardField.locator('.numeric-custom')).toBeVisible();
  // Pre-filled from the card that is already there, so nothing jumps.
  await expect(boxes.first()).toHaveValue('7');
  await expect(boxes.nth(1)).toHaveValue('5');
  await boxes.first().fill('4');
  await boxes.first().dispatchEvent('change');
  await boxes.nth(1).fill('3');
  await boxes.nth(1).dispatchEvent('change');
  // A smaller card needs more faces for the same content, which is the proof the
  // number reached the solver rather than only the input.
  await expect.poll(() => faceCount(page), { timeout: 120_000 })
    .toBeGreaterThan(before);

  // Colours: six swatches, and changing one repaints the sheet without touching
  // the theme's typography.
  const colourField = field(page, 'Colours');
  await expect(colourField.locator('.swatches')).toBeHidden();
  await colourField.getByRole('radio', { name: 'Custom' }).click();
  await expect(colourField.locator('.swatches')).toBeVisible();
  await expect(colourField.locator('.swatch')).toHaveCount(6);
  /** How many marks on the focused face are painted in a given colour. */
  const painted = (/** @type {string} */ hex) => page.evaluate((want) => [
    ...document.querySelectorAll('.face.focused svg rect'),
  ].filter((r) => (r.getAttribute('fill') ?? '').toLowerCase() === want).length, hex);

  const communication = await painted('#0b67a3');
  expect(communication).toBeGreaterThan(0);
  await colourField.locator('.swatch').first().evaluate((node) => {
    /** @type {HTMLInputElement} */ (node).value = '#008080';
    node.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect.poll(() => painted('#008080'), { timeout: 120_000 }).toBe(communication);
  expect(await painted('#0b67a3')).toBe(0);
});

test('the card being worked on comes back after a reload', async ({ page }) => {
  // Every setting is kept as it is made. A phone closes an app without asking, and
  // the studio used to reopen on the defaults with only the text edits kept.
  await page.goto('/customize.html?target=es&source=en');
  await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });
  const cards = page.getByRole('radiogroup', { name: 'Card size' });
  const row = (/** @type {string} */ id) => page.locator(`#tree li[data-concept="${id}"] input[type="checkbox"]`);
  const toilets = page.locator('#tree > li')
    .filter({ has: page.locator('li[data-concept^="toilets."]') })
    .locator('summary input[type="checkbox"]');
  const checked = (/** @type {import('@playwright/test').Locator} */ at) => expect(at).toHaveAttribute('aria-checked', 'true');

  await cards.getByRole('radio', { name: '5×7in', exact: true }).click();
  await field(page, 'Colours').getByRole('radio', { name: 'Parchment', exact: true }).click();
  await field(page, 'PNG resolution').getByRole('radio', { name: 'Print', exact: true }).click();
  await row('social-basics.hello').uncheck();
  await toilets.uncheck();
  await expect(row('toilets.where-toilet')).toBeDisabled();
  await page.getByRole('radio', { name: 'Cut', exact: true }).click();
  await expect(page.locator('#face-area .duplex')).toBeVisible({ timeout: 60_000 });

  await page.reload();
  // Cut is part of the card, so the canvas opens on the paired sides it shows.
  await expect(page.locator('#face-area .duplex')).toBeVisible({ timeout: 90_000 });
  await checked(cards.getByRole('radio', { name: '5×7in', exact: true }));
  await checked(field(page, 'Colours').getByRole('radio', { name: 'Parchment', exact: true }));
  await checked(field(page, 'PNG resolution').getByRole('radio', { name: 'Print', exact: true }));
  await checked(page.getByRole('radio', { name: 'Cut', exact: true }));
  await expect(row('social-basics.hello')).not.toBeChecked();
  await expect(toilets).not.toBeChecked();

  // A change of reader is a change of pair, and the address follows it -- so the
  // reload after one opens the card on screen, not the old pair's.
  await page.selectOption('#source', 'de');
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await expect(page).toHaveURL(/source=de/);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await checked(page.getByRole('radiogroup', { name: 'Kartengröße' })
    .getByRole('radio', { name: '5×7in', exact: true }));
});

test('the gloss menu offers only languages with rows on file', async ({ page }) => {
  // Every registered language has a pack now, so the negative half of this is
  // served rather than found: one language is hollowed out in the coverage report
  // the page reads. Looping over a list that is empty in practice asserts nothing,
  // and this is the check that stopped the studio offering Spanish glosses, 404ing
  // on fifteen files and rendering a blank sheet in silence.
  const { code, coverage } = withoutPack('ko');
  await page.route('**/data/coverage.json', (route) => route.fulfill({
    contentType: 'application/json', body: JSON.stringify(coverage),
  }));

  await page.goto('/customize.html?target=zh-Hans&source=en');
  await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });

  const offered = await page.locator('#source option').evaluateAll((os) => os.map((o) => o.value));
  for (const lang of translated) {
    if (lang.bcp47 === 'zh-Hans' || lang.bcp47 === code) continue;   // target, and the hollowed one
    expect(offered, `${lang.bcp47} has rows`).toContain(lang.bcp47);
  }
  expect(offered, `${code} was emptied`).not.toContain(code);
  expect(offered).not.toContain('zh-Hans');   // never a gloss into the target
});

test('the tree, the sheet and the term picker all call a section the same thing', async ({ page }) => {
  // Section headings follow the source language, and three separate places render
  // them. The tree and the picker kept using `title_en` after the sheet stopped, so
  // a German reader saw "Sozial + Basics" typeset beside "Social + basics" listed.
  await page.goto('/customize.html?target=ja&source=de');
  await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });

  // `.tree-color-wrap` is a span too, so the title is the one that is not a wrapper.
  const inTree = await page.locator(
    '.tree summary > span:not(.count):not(.tree-color-wrap)').first().textContent();
  expect(inTree).toBe('Sozial + Basics');

  await page.locator('details.add-term summary').click();
  const inPicker = await page.locator('#add-section option').first().textContent();
  expect(inPicker).toBe(inTree);

  // And the sheet itself is typeset from the same string.
  const onSheet = await page.locator('.face svg text').evaluateAll(
    (nodes) => nodes.map((n) => n.textContent).filter(Boolean),
  );
  expect(onSheet).toContain('Sozial');
});


test('changing the gloss language changes the interface language with it', async ({ page }) => {
  // The sheet, the warnings and the tree all followed the new language; the sixty
  // control labels around them did not, because they are `t(...)` passed in as
  // values and no code path swapped the catalogue. The panel is rebuilt now.
  await page.goto('/customize.html?target=ja&source=en');
  await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');

  await page.selectOption('#source', 'de');
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  // A label in the same panel as the control that was just used.
  await expect(page.locator('label[for="source"]')).toHaveText('Übersetzungssprache');
  // The pair, which named both languages in English whatever the interface said.
  //
  // The isolates are stripped rather than expected, because they are not content.
  // `t()` wraps a letter-bearing insert in FSI/PDI so a language name written in
  // another script cannot drag the sentence's punctuation around it -- which is
  // exactly what these two inserts are -- and the marks are invisible. Asserting on
  // them would tie this test to a bidi decision it is not about.
  await expect.poll(async () => (await page.locator('#pair').textContent() ?? '')
    .replace(/[\u2068\u2069]/g, '')).toBe('Japanisch nach Deutsch');
  // And the column toggles, which name the two languages themselves.
  await expect(page.getByRole('checkbox', { name: 'Japanisch', exact: true })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Deutsch', exact: true })).toBeVisible();
});

// The clock band is the one control that exists only for the phone aspect ratio,
// so the condition that shows it is load-bearing.
test('the clock band survives a custom phone size', async ({ page }) => {
  await page.goto('/customize.html?target=zh-Hans&source=en');
  await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });

  const clock = page.locator('.panel-field', { hasText: 'Keep clear for the clock' });
  // Not on paper.
  await expect(clock).toBeHidden();

  await page.getByRole('radio', { name: 'Phone screen' }).click();
  await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });
  await expect(clock).toBeVisible();
  // Scoped to the clock field: there is an "Older Android" phone model now too.
  await expect(clock.getByRole('radio', { name: 'Android', exact: true })).toBeVisible();

  // And through a custom size, which is what the flag on the geometry buys over
  // asking which preset the numbers still match.
  //
  // Scoped by the field's own title rather than by `hasText`, which matches any
  // descendant text: the phone ladder now prints the models each preset covers, and
  // the generic card's roll calls it "a plain 2.5x5.5in card", so `hasText: 'Card'`
  // found two fields and both have a Custom segment.
  await page.locator('.panel-field')
    .filter({ has: page.locator('.panel-field-title', { hasText: /^Card$/ }) })
    .getByRole('radio', { name: 'Custom' }).click();
  await expect(clock).toBeVisible();
});

test('a row highlight lands on the row it names', async ({ page }) => {
  // Both overlays place themselves as percentages of the page's own units against
  // the face div, so the div has to be exactly the drawn page. It was the panel's
  // full width with the SVG centred inside at a fixed 672px, which offset every
  // hit box and every drag handle from the ink.
  await page.goto('/customize.html?target=zh-Hans&source=en');
  const face = page.locator('.face.focused');
  await expect(face).toBeVisible({ timeout: 90_000 });

  const gap = await face.evaluate((el) => {
    const svg = el.querySelector('svg');
    const a = el.getBoundingClientRect();
    const b = svg.getBoundingClientRect();
    return { dx: Math.abs(a.left - b.left), dy: Math.abs(a.top - b.top),
      dw: Math.abs(a.width - b.width), dh: Math.abs(a.height - b.height) };
  });
  // 2px of slack for the face's 1px border, which the client rect includes and the
  // overlays' `inset: 0` correctly does not.
  for (const [k, v] of Object.entries(gap)) {
    expect(v, `${k} between the face box and the drawn page`).toBeLessThanOrEqual(2);
  }

  // And a hit box sits over real ink: the first row's box should contain a glyph.
  const over = await face.evaluate((el) => {
    const hit = el.querySelector('.hit');
    const h = hit.getBoundingClientRect();
    const texts = [...el.querySelectorAll('svg text')].map((t) => t.getBoundingClientRect());
    return texts.some((t) => t.left >= h.left - 2 && t.right <= h.right + 2
      && t.top >= h.top - 2 && t.bottom <= h.bottom + 2);
  });
  expect(over, 'the first row box should contain the row it refers to').toBe(true);
});

test('the seams between the studio panels can be dragged, and stay', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.goto('/customize.html?target=es&source=en');
  await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });

  const format = page.locator('.studio > section').first();
  const before = (await format.boundingBox()).width;

  const seam = page.locator('#resize-format');
  const box = await seam.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();

  const after = (await format.boundingBox()).width;
  expect(after).toBeGreaterThan(before + 80);

  // A width you have to set on every visit is worse than one you cannot set.
  await page.reload();
  await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });
  const kept = (await page.locator('.studio > section').first().boundingBox()).width;
  expect(Math.abs(kept - after)).toBeLessThan(4);
});

test('the tree offers only concepts that belong on this target', async ({ page }) => {
  // 32 concepts mean something for one target only, and the tree listed all of
  // them for every target -- ticked, and counted in the section total -- while
  // the sheet correctly did not print them. A Spanish sheet offered a paragraph
  // about Thai politeness particles.
  await page.goto('/customize.html?target=es&source=en');
  await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });
  await page.locator('.tree summary').first().click();
  await expect(page.locator('.tree')).not.toContainText('Thai politeness');

  // And it is still there for the target it is about.
  await page.goto('/customize.html?target=th&source=en');
  await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });
  await page.locator('.tree summary').first().click();
  await expect(page.locator('.tree')).toContainText('Thai politeness');
});

test('a column that cannot be filled is not offered', async ({ page }) => {
  // A target with no alternate script and one with no romanisation system can never
  // fill those columns, and their toggles drew an empty dashed rule -- which reads
  // as broken rather than as "your language has one script".
  await page.goto('/customize.html?target=es&source=en');
  await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });
  const group = page.locator('.segmented[role="group"]').first();
  await expect(group.getByRole('checkbox', { name: 'Other script' })).toHaveCount(0);
  await expect(group.getByRole('checkbox', { name: 'Romanisation' })).toHaveCount(0);

  // Mandarin has both, and names them.
  await page.goto('/customize.html?target=zh-Hans&source=en');
  await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });
  await expect(page.getByRole('checkbox', { name: 'Han (Traditional)' })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Pinyin' })).toBeVisible();
});

test('a section can be recoloured, and every term shows its importance', async ({ page }) => {
  await page.goto('/customize.html?target=es&source=en');
  await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });
  // The first section is open already.
  await expect(page.locator('.tree details').first()).toHaveAttribute('open', '');

  // Importance is what the priority ladder is a floor on, so the tree is where its
  // effect is legible. It was carried on the concept row and thrown away.
  const weights = page.locator('.items .weight');
  expect(await weights.count()).toBeGreaterThan(5);
  await expect(weights.first()).toHaveText(/^[01]\.\d\d$/);

  // Colour is how the sheet codes its sections, so which section takes which is an
  // editorial choice. The swatch opens a menu of the five roles -- it used to advance
  // to the next one on each click, which is a control you can neither find nor aim.
  const swatch = page.locator('.tree-color').first();
  const shade = () => swatch.evaluate((b) => {
    const mark = b.firstElementChild;
    return mark.getAttribute('stroke') ?? mark.getAttribute('style');
  });
  const before = await shade();
  await swatch.click();
  const menu = page.locator('.role-menu').first();
  await expect(menu).toBeVisible();
  await expect(menu.locator('.role-option')).toHaveCount(5);
  await expect(menu.locator('.role-option.current')).toHaveCount(1);
  // Pick one that is not the current one, and the swatch and the sheet both follow.
  await menu.locator('.role-option:not(.current)').first().click();
  await expect(menu).toBeHidden();
  await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });
  await expect.poll(shade).not.toBe(before);
  await expect.poll(async () => menu.locator('.role-option.current').count()).toBe(1);

  // And none of that folded the section, which a <summary> click would.
  await expect(page.locator('.tree details').first()).toHaveAttribute('open', '');
});

test('switching a section off keeps the rows another section had switched off', async ({ page }) => {
  // The other half of the phone's chip fix, pinned where it already held: a section's
  // own tick in the list touches that section and no other.
  await page.goto('/customize.html?target=es&source=en');
  await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });
  const row = (/** @type {string} */ id) => page.locator(`#tree li[data-concept="${id}"] input[type="checkbox"]`);
  await row('social-basics.hello').uncheck();
  await expect(row('social-basics.hello')).not.toBeChecked();
  const toilets = page.locator('#tree > li')
    .filter({ has: page.locator('li[data-concept^="toilets."]') })
    .locator('summary input[type="checkbox"]');
  await toilets.uncheck();
  await expect(row('toilets.where-toilet')).toBeDisabled();
  await expect(row('social-basics.hello')).not.toBeChecked();
  await toilets.check();
  await expect(row('toilets.where-toilet')).toBeChecked();
  await expect(row('social-basics.hello')).not.toBeChecked();
});

test('balancing into a hidden section excludes unreviewed legacy custom rows and keeps explicit picks', async ({ page }) => {
  const pair = new Set(['toilets.where-toilet', 'kind-words.you-are-very-kind']);
  await page.route('**/data/concepts/*.csv', async (route) => {
    const response = await route.fetch();
    const rows = parseTable(await response.text());
    await route.fulfill({ response, body: serialize(Object.keys(rows[0]),
      rows.filter((row) => pair.has(row.concept_id))) });
  });
  await page.addInitScript(() => {
    localStorage.clear();
    // Older imported extras did not carry explicit selection flags. An explicit
    // pick in the same hidden section must still survive opening it.
    localStorage.setItem('plg.edits.zh-Hans__en', JSON.stringify({ overrides: {}, extras: [
      { conceptId: 'custom.legacy', sectionId: 'kind-words', template: 'entry', weight: 1,
        values: { script: 'LEGACY-ROW', gloss: 'Legacy custom row' } },
      { conceptId: 'custom.picked', sectionId: 'kind-words', template: 'entry', weight: 1,
        values: { script: 'PICKED-ROW', gloss: 'Explicitly picked custom row' } },
    ] }));
    localStorage.setItem('plg.studio.zh-Hans__en', JSON.stringify({ spec: { selection: {
      sections: { 'kind-words': false }, items: { 'custom.picked': true },
    } } }));
  });
  await page.goto(STUDIO);
  await expectIncluded(page, 1);
  await page.locator('#balance').click();
  const proposal = page.locator('#diff input[type=checkbox]');
  await expect(proposal).toHaveCount(1);
  await expect(proposal).toHaveAttribute('data-concept', 'kind-words.you-are-very-kind');
  await page.locator('#diff button.primary').click();
  await expect(page.locator('#diff')).toBeHidden();
  await expectIncluded(page, 3);
  await expect(page.locator('.items li[data-concept="custom.legacy"] input[type=checkbox]')).not.toBeChecked();
  await expect(page.locator('.items li[data-concept="custom.picked"] input[type=checkbox]')).toBeChecked();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('plg.edits.zh-Hans__en')));
  expect(saved.extras.map((row) => row.conceptId)).toEqual(['custom.legacy', 'custom.picked']);
});

test('balancing marks what it changed, until the next interaction', async ({ page }) => {
  // Two real corpus rows rated duplicate, in separate sections so their identical
  // target wording is not merged into one printed row. Keep the fixture small and
  // make a removal proposal mandatory rather than passing when there is none.
  const pair = new Set(['room-problems.the-toilet-will-not-flush', 'toilets.the-toilet-will-not-flush']);
  await page.route('**/data/concepts/*.csv', async (route) => {
    const response = await route.fetch();
    const text = await response.text();
    const rows = parseTable(text);
    const headers = Object.keys(rows[0]);
    await route.fulfill({ response, body: serialize(headers, rows.filter((row) => pair.has(row.concept_id))) });
  });
  await page.goto('/customize.html?target=zh-Hans&source=en');
  await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });
  await expectIncluded(page, 2);
  await page.locator('#balance').click();
  const apply = page.locator('#diff button.primary');
  await expect(apply).toBeDisabled();
  await page.locator('#diff input[type=checkbox]').check();
  await expect(apply).toBeEnabled();
  await apply.click();
  await expect(page.locator('#diff')).toBeHidden();
  await expectIncluded(page, 1);
  const changed = page.locator('.items li.added, .items li.removed');
  await expect.poll(() => changed.count(), { timeout: 30_000 }).toBeGreaterThan(0);

  // And it is a diff, not a decoration: the next interaction clears it.
  await page.locator('.items input[type=checkbox]').first().click();
  await expect.poll(() => changed.count(), { timeout: 30_000 }).toBe(0);
});

test('choosing a phone reveals the models, with their aspect ratios', async ({ page }) => {
  await page.goto('/customize.html?target=zh-Hans&source=en');
  await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });

  const field = page.locator('.panel-field', { hasText: 'Which phone' });
  // A wallpaper setting has no meaning on paper.
  await expect(field).toBeHidden();

  await page.getByRole('radio', { name: 'Phone screen' }).click();
  await expect(page.locator('.face.focused')).toBeVisible({ timeout: 120_000 });
  await expect(field).toBeVisible();

  // 16:9 and 20:9 differ by a quarter of the screen's height, so the ratio is the
  // fact that decides and it is in the label.
  const pixel = field.getByRole('radio', { name: 'Pixel' });
  await expect(pixel).toBeVisible();
  await expect(pixel).toHaveAttribute('title', /2\.22:1/);

  // **Which phones a shape covers is in the caption.** A 16 Plus is the same 19.5:9
  // as a 16 -- which is why it fits -- and a caption reading "iPhone 15/16" was no
  // way to find that out. It was briefly a paragraph of prose under the ladder as
  // well; that came out again as too verbose for what the caption already says, so
  // the assertion is on the caption naming the family and on the roll surviving as
  // the hover tooltip, where prose costs nothing.
  const plus = field.getByRole('radio', { name: 'iPhone Plus' });
  await expect(plus).toContainText('iPhone Plus & Max');
  await expect(plus).toHaveAttribute('title', /16 Plus/);
  await plus.click();
  // And the ratio alone on the sub line -- the diagonal each preset was sized from
  // is an engineering note, not something to choose between.
  await expect(plus.locator('.segment-sub')).toHaveText('2.17:1');

  // And a named model arrives with the clock band already set, which is the whole
  // reason a wallpaper preset knows which phone it is for.
  const clock = page.locator('.panel-field', { hasText: 'Keep clear for the clock' });
  await expect(clock.getByRole('radio', { name: 'iPhone', exact: true })).toBeChecked();

  // Picking one changes the sheet's shape. The face div carries the page's own
  // aspect, so that is the thing to watch.
  const aspect = () => page.locator('.face.focused')
    .evaluate((el) => Number(getComputedStyle(el).getPropertyValue('--face-aspect')));
  await expect.poll(aspect, { timeout: 120_000 }).toBeCloseTo(196 / 425, 2);
  await field.getByRole('radio', { name: 'iPhone SE' }).click();
  await expect.poll(aspect, { timeout: 120_000 }).toBeCloseTo(1 / 1.778, 2);
});

test('a header or footer can carry a folio, the pair, or your own text', async ({ page }) => {
  // There was no page furniture at all: no folio, no running head, nothing naming
  // the pair on the paper. The band comes out of the margin in `contentBox`, so
  // everything downstream adapts with no knowledge of it.
  await page.goto('/customize.html?target=zh-Hans&source=en');
  await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });

  const field = page.locator('.panel-field', { hasText: 'Header / footer' });
  // **Two bands, each its own checkbox.** This was one three-way choice of
  // none/top/bottom, which made a header and a footer mutually exclusive for no
  // reason but the shape of the type.
  await expect(field.locator('#head-on')).not.toBeChecked();
  await expect(field.locator('#foot-on')).not.toBeChecked();

  await field.locator('#foot-on').check();
  await expect(field.locator('#foot-text')).toBeAttached();
  // Checkboxes, not menus: a position takes any number of slots, so the question is
  // "which of these five" rather than "one of these five". The folio arrives already
  // ticked, so turning the band on prints a page number without hunting for one.
  await expect(page.locator('#foot-right-page')).toBeChecked();
  await page.locator('#foot-left-pair').check();

  const texts = () => page.locator('.face.focused svg text')
    .evaluateAll((ns) => ns.map((n) => n.textContent));
  await expect.poll(async () => (await texts()).some((s) => / – /.test(s)),
    { timeout: 120_000 }).toBe(true);
  await expect.poll(async () => (await texts()).some((s) => /^\d+ \/ \d+$/.test(s)),
    { timeout: 120_000 }).toBe(true);

  // Custom text reveals the box and reaches the page.
  await page.locator('#foot-left-custom').check();
  await expect(page.locator('#foot-text')).toBeVisible();
  await page.locator('#foot-text').fill('If found, call +1 555 0100');
  await page.locator('#foot-text').press('Enter');
  await expect.poll(async () => (await texts()).some((s) => s.includes('555 0100')),
    { timeout: 120_000 }).toBe(true);

  // And a header on top of it, which is the point of the change.
  await field.locator('#head-on').check();
  await page.locator('#head-center-region').check();
  await expect.poll(async () => (await texts()).some((s) => /110/.test(s)),
    { timeout: 120_000 }).toBe(true);
  await expect.poll(async () => (await texts()).some((s) => s.includes('555 0100')),
    { timeout: 120_000 }).toBe(true);
});

test('the paper takes a colour of its own, and low ink takes it away', async ({ page }) => {
  // Four modes, and the two gradients are a grid of flat cells rather than a real
  // gradient: the plan carries flat fills, which is what lets the DOM preview and the
  // PDF agree, and `pdf-lib` reaches a gradient only through a raw shading
  // dictionary. It is invisible because every wash here is a few percent off white.
  await page.goto('/customize.html?target=sw&source=en');
  await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });
  const rects = () => page.locator('.face.focused svg rect').count();
  const plain = await rects();

  // `tint` is one flat rect and is taken literally -- the swatch *is* the paper
  // colour, not a colour to dilute, which is what the first version got wrong.
  //
  // Counted as page-sized rects rather than as all of them, because turning any wash
  // on also draws the light half of the row alternation: an unpainted row would show
  // the wash through and the two-colour banding would stop reading. So the total
  // grows by the wash plus one rect per light row, and what this asserts is that the
  // *wash* is a single rect rather than a grid.
  const pageRects = () => page.locator('.face.focused svg rect')
    .evaluateAll((nodes) => nodes.filter((n) => Number(n.getAttribute('width')) > 400).length);
  const plainPage = await pageRects();
  await page.getByRole('radio', { name: 'Tint', exact: true }).click();
  await expect.poll(pageRects).toBe(plainPage + 1);
  const swatch = page.locator('input[type="color"]:visible').last();
  await expect(swatch).toBeVisible();
  const chosen = (await swatch.inputValue()).toUpperCase();
  // Not the *first* rect: `render/svg.js` lays a white paper rect down before
  // anything from the plan, so the wash is the one after it.
  await expect.poll(async () => page.locator('.face.focused svg rect')
    .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('fill'))))
    .toContain(chosen);

  // Both gradients cover the page in cells, and each cell is a different colour.
  for (const mode of ['Flag', 'Sections']) {
    await page.getByRole('radio', { name: mode, exact: true }).click();
    await expect.poll(rects, { timeout: 60_000 }).toBeGreaterThan(plain + 50);
    const fills = await page.locator('.face.focused svg rect').evaluateAll(
      (nodes) => nodes.slice(0, 60).map((n) => n.getAttribute('fill')));
    expect(new Set(fills).size, `${mode} should vary across the page`).toBeGreaterThan(8);
  }

  // And it is the first thing ink mode drops, for the same reason row shading is:
  // many printers render a 3% tint as nothing and the rest spend colour on the whole
  // page to do it.
  await page.getByRole('radio', { name: 'Low ink', exact: true }).click();
  await expect.poll(rects, { timeout: 60_000 }).toBe(plain);
});

test('the furniture band takes three positions, several slots each', async ({ page }) => {
  await page.goto('/customize.html?target=zh-Hans&source=en');
  await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });
  // Off by default, but the folio is already ticked -- so turning the band on gives
  // a page number without hunting for one.
  await page.locator('#foot-on').check();
  await expect(page.locator('#foot-right-page')).toBeChecked();
  await expect.poll(async () => (await page.locator('.face.focused svg text').allTextContents())
    .some((s) => /^\d+ \/ \d+$/.test(s)), { timeout: 60_000 }).toBe(true);

  // Three positions, and a position takes more than one slot.
  await page.locator('#foot-left-region').check();
  await page.locator('#foot-center-pair').check();
  await page.locator('#foot-left-page').check();
  await expect.poll(async () => {
    const said = (await page.locator('.face.focused svg text').allTextContents()).join('');
    return said.includes('•') && /police/.test(said) && /Chinese/.test(said);
  }, { timeout: 60_000 }).toBe(true);

  // The emergency number is emphasised; the words around it are not.
  const bold = await page.locator('.face.focused svg text[font-weight="700"], '
    + '.face.focused svg text[style*="bold"]').allTextContents();
  expect(bold.join('')).toMatch(/\d/);

  // **A band may be a tab rather than a rule across the face**, which gathers all
  // three positions into one edge. The furniture keeps its line either way; what
  // changes is where on that line it sits.
  const spread = await page.locator('.face.focused svg text').evaluateAll(
    (ns) => ns.map((n) => Number(n.getAttribute('x'))),
  );
  // A swatch, not a dropdown: the band's colour is the one setting in this panel
  // whose options can only be shown rather than named.
  await page.locator('#foot-colour [data-colour="roles.alert"]').click();
  const field = page.locator('.panel-field', { hasText: 'Header / footer' });
  await field.getByRole('radio', { name: 'Right tab', exact: true }).click();
  await expect.poll(async () => {
    const xs = await page.locator('.face.focused svg text').evaluateAll(
      (ns) => ns.map((n) => Number(n.getAttribute('x'))),
    );
    // The leftmost furniture moved right: nothing now starts at the left margin that
    // did not before.
    return Math.max(...xs) > Math.max(...spread) - 1;
  }, { timeout: 60_000 }).toBe(true);
});

test('the card keeps the page aspect however the panels are sized', async ({ page }) => {
  // The face's aspect is the *page's*, and a `viewBox` inside an element of a
  // different aspect letterboxes: white bands down the sides of the card, and every
  // hit box -- which is positioned against the face -- offset from the ink it
  // annotates, because the ink had moved inside the element and the hits had not.
  //
  // It held at the default sizes and broke once the panel seams were dragged wide,
  // which is why it survived two reports. The cause was `74vh`: a guess at the
  // available height that did not know about the toolbar above the card or the
  // thumbnail strip below it, so the flex item was squeezed to the real height and
  // the aspect lost. The height is measured now, from a size container.
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/customize.html?target=es&source=en');
  await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });
  await page.waitForTimeout(1500);

  /** The face's aspect, and how far the first ink is from the first hit box. */
  const check = () => page.evaluate(() => {
    const face = document.querySelector('.face.focused');
    const svg = face.querySelector('svg');
    const sb = svg.getBoundingClientRect();
    const fb = face.getBoundingClientRect();
    const hit = Math.min(...[...face.querySelectorAll('.hit')]
      .map((h) => h.getBoundingClientRect().left - sb.left));
    const ink = Math.min(...[...svg.querySelectorAll('text')]
      .map((t) => t.getBoundingClientRect().left - sb.left));
    return { aspect: fb.width / fb.height, offset: ink - hit };
  });

  for (const stage of ['default', 'dragged']) {
    if (stage === 'dragged') {
      for (const [id, dx] of [['resize-format', -400], ['resize-content', 400]]) {
        const b = await page.locator(`#${id}`).boundingBox();
        await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
        await page.mouse.down();
        await page.mouse.move(b.x + b.width / 2 + dx, b.y + b.height / 2, { steps: 10 });
        await page.mouse.up();
      }
      await page.waitForTimeout(3000);
    }
    const { aspect, offset } = await check();
    expect(Math.abs(aspect - 1.4), `${stage}: aspect ${aspect.toFixed(3)}`).toBeLessThan(0.02);
    // A hit opens at its column's edge and the ink a few points inside it, past the
    // section rule and the cell padding. Tens of pixels means the two have come
    // apart, which is the bug.
    expect(offset, `${stage}: ink sits ${offset.toFixed(0)}px from its hit box`)
      .toBeLessThan(14);
  }
});

test('an edit belongs to its pair, and a new column reaches the tree', async ({ page }) => {
  // Two state transitions that had no coverage, and both were wrong.
  await page.goto('/customize.html?target=zh-Hans&source=en');
  await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });

  // **An edit belongs to the pair it was made on.** `edits` is keyed on
  // (target, source) in localStorage, and changing the reader left the previous
  // pair's overrides in memory -- so they showed on the new sheet, and the next save
  // filed them under the new pair's key.
  const row = page.locator('.items li').first();
  await row.locator('.item-edit-open').click();
  const form = row.locator('.item-edit');
  await expect(form).toBeVisible();
  await form.locator('input').last().fill('MARKER-EN');
  await form.locator('button[type="submit"]').click();
  await expect.poll(async () => row.locator('.cell.respell').textContent(),
    { timeout: 60_000 }).toBe('MARKER-EN');

  await page.selectOption('#source', 'de');
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await expect(page.locator('.items li').first().locator('.cell.respell'),
    'an English edit must not appear on the German sheet').not.toContainText('MARKER-EN');

  // And it is still there when the pair it belongs to comes back.
  await page.selectOption('#source', 'en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('.items li').first().locator('.cell.respell')).toHaveText('MARKER-EN');

  // **A column switched on reaches the tree and the editor.** A row carries one cell
  // per shown column and the editor one input per cell, both built when the tree is
  // constructed -- and the rebuild key tracked only custom terms, so enabling a
  // column left the tree with no cell for it and never caught up.
  expect(await page.locator('.items li .cell.ipa').count()).toBe(0);
  await page.getByRole('checkbox', { name: 'IPA', exact: true }).check();
  await expect.poll(async () => page.locator('.items li .cell.ipa').count(),
    { timeout: 90_000 }).toBeGreaterThan(0);
  await page.locator('.items li').first().locator('.item-edit-open').click();
  await expect(page.locator('.item-edit input#edit-social-basics\\.hello-ipa')).toHaveCount(1);
});

test('an edit with a column hidden keeps the correction made in it', async ({ page }) => {
  // The editor offers only the columns on view. Saving it used to replace the row's
  // whole override, so an IPA fix vanished at the next edit made with IPA hidden.
  await page.goto('/customize.html?target=es&source=en');
  await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });
  const ipa = page.getByRole('checkbox', { name: 'IPA', exact: true });
  const row = () => page.locator('.items li').first();
  const id = await row().getAttribute('data-concept');
  /** @param {string} fieldId @param {string} text */
  const edit = async (fieldId, text) => {
    await row().locator('.item-edit-open').click();
    const form = row().locator('.item-edit');
    await form.locator(`input[id="edit-${id}-${fieldId}"]`).fill(text);
    await form.locator('button[type="submit"]').click();
    await expect.poll(async () => row().locator(`.cell.${fieldId}`).textContent(), { timeout: 60_000 }).toBe(text);
  };
  const saved = () => page.evaluate((conceptId) => {
    const key = Object.keys(localStorage).find((k) => k.includes('edits.es__en'));
    return key ? JSON.parse(localStorage.getItem(key) ?? '{}').overrides?.[conceptId]?.values : undefined;
  }, id);

  await ipa.check();
  await expect.poll(async () => page.locator('.items li .cell.ipa').count(), { timeout: 90_000 }).toBeGreaterThan(0);
  await edit('ipa', 'MARKER-IPA');
  await ipa.uncheck();
  await expect.poll(async () => page.locator('.items li .cell.ipa').count(), { timeout: 90_000 }).toBe(0);
  await edit('gloss', 'MARKER-GLOSS');
  expect(await saved()).toMatchObject({ ipa: 'MARKER-IPA', gloss: 'MARKER-GLOSS' });
  await ipa.check();
  await expect.poll(async () => row().locator('.cell.ipa').textContent(), { timeout: 90_000 }).toBe('MARKER-IPA');
});

test('a dark card is the Dark palette, and it darkens the card, not the app', async ({ page }) => {
  // There was a "Dark card" switch under the palette too: a shortcut to the same
  // palette and back, so two controls for one choice. The palette is the one left.
  await page.goto('/customize.html?target=es&source=en');
  await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });
  await expect(page.getByRole('switch', { name: 'Dark card' })).toHaveCount(0);
  // The dark theme lays its own paper over the page, so its colour is on a page-sized rect.
  const darkPaper = () => page.evaluate(() => {
    const svg = document.querySelector('.face.focused svg') ?? document.querySelector('.face svg');
    const width = svg?.getAttribute('viewBox')?.split(' ')[2];
    return [...(svg?.querySelectorAll('rect') ?? [])]
      .some((r) => r.getAttribute('fill')?.toLowerCase() === '#14191e' && r.getAttribute('width') === width);
  });
  const colours = field(page, 'Colours');
  await colours.getByRole('radio', { name: 'Dark', exact: true }).click();
  await expect.poll(darkPaper, { timeout: 60_000 }).toBe(true);
  expect(await page.evaluate(() => document.documentElement.dataset.theme ?? '')).toBe('');
  await colours.getByRole('radio', { name: 'Reference', exact: true }).click();
  await expect.poll(darkPaper, { timeout: 60_000 }).toBe(false);
});

test('choosing a segment does not widen it, so its row cannot reflow', async ({ page }) => {
  // A chosen caption goes bold, and bold is wider: "Phone screen" grew ten pixels
  // when picked, which in a full row pushed the last segment onto a line of its own.
  // Every caption now carries its bold width unseen, so no segment changes size.
  await page.goto('/customize.html?target=es&source=en');
  await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });
  const cards = page.getByRole('radiogroup', { name: 'Card size' });
  const boxes = () => cards.locator(':scope > .segment').evaluateAll(
    (all) => all.map((b) => { const r = b.getBoundingClientRect(); return [r.width, r.top]; }),
  );
  const before = await boxes();
  for (const name of ['Phone screen', 'Credit card']) {
    await cards.getByRole('radio', { name, exact: true }).click();
    await expect(cards.getByRole('radio', { name, exact: true })).toHaveAttribute('aria-checked', 'true');
    expect(await boxes(), `after choosing ${name}`).toEqual(before);
  }
});

test('columns end flush by default, and Ragged leaves them where their rows end', async ({ page }) => {
  await page.goto('/customize.html?target=es&source=en');
  await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });
  const ends = field(page, 'Column ends');
  await expect(ends.getByRole('radio', { name: 'Flush', exact: true })).toHaveAttribute('aria-checked', 'true');
  // The credit card has dozens of short columns, so there is room to dress either way.
  await page.getByRole('radio', { name: 'Credit card', exact: true }).click();
  await expect.poll(() => page.locator('.face.focused svg').first().getAttribute('viewBox'),
    { timeout: 120_000 }).toMatch(/^0 0 242\.65 /);
  const faces = () => page.locator('.face-strip .face svg').evaluateAll((all) => all.map((svg) => svg.innerHTML).join(''));
  const flush = await faces();
  await ends.getByRole('radio', { name: 'Ragged', exact: true }).click();
  await expect.poll(faces, { timeout: 120_000 }).not.toBe(flush);
  await ends.getByRole('radio', { name: 'Flush', exact: true }).click();
  await expect.poll(faces, { timeout: 120_000 }).toBe(flush);
});

test('a folded card\'s size can be the folded card or the unfolded sheet', async ({ page }) => {
  // Bifold used to mean one thing: the size chosen is the folded card, and the sheet
  // is twice as wide. The reader can now say the size is the unfolded sheet instead.
  await page.goto('/customize.html?target=es&source=en');
  const width = () => page.evaluate(() => Number(
    (document.querySelector('.face.focused svg') ?? document.querySelector('.face svg'))?.getAttribute('viewBox')?.split(' ')[2]));
  await expect.poll(width).toBe(504);
  const basis = page.getByRole('radiogroup', { name: 'The size is' });
  await expect(basis).toBeHidden();
  await page.getByRole('radio', { name: 'Bifold' }).click();
  await expect(basis).toBeVisible();
  await expect.poll(width).toBe(1008);
  await basis.getByRole('radio', { name: 'Unfolded sheet' }).click();
  await expect.poll(width).toBe(504);
  await basis.getByRole('radio', { name: 'Folded card' }).click();
  await expect.poll(width).toBe(1008);
});

test('how the reader speaks is asked in the panel, and the rest of them is in the settings', async ({ page }) => {
  // It was a Settings button in the format panel opening a dialog with a second light
  // switch in its header. The question that changes the card is the panel's own now;
  // the reader's details and saved copy are behind the bars, as on the boards.
  await page.addInitScript(() => localStorage.clear());
  await page.goto('/customize.html?target=ru&source=en');
  const panel = page.locator('#format');
  await expect(panel.locator('.speaker-axis')).toHaveCount(1);
  await expect(panel.getByRole('switch')).toHaveCount(0);
  await panel.getByRole('radio', { name: 'A woman' }).check();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('plg.speaker'))).toContain('feminine');

  await page.locator('#site-menu').click();
  const settings = page.locator('dialog.site-settings');
  await expect(settings.getByRole('switch')).toHaveCount(1);
  await expect(settings.getByText('Your name')).toBeVisible();
  await expect(settings.getByRole('button', { name: 'Save a copy' })).toBeVisible();
  await expect(settings.locator('.speaker-axis')).toHaveCount(0);
});

test('on a phone the studio\'s one menu holds its settings, not a door to them', async ({ page }) => {
  // The header had two buttons of three bars, and folded together the settings became
  // an item opening a dialog that held one switch. The menu carries the switch itself.
  await page.setViewportSize({ width: 390, height: 760 });
  await page.goto('/customize.html?target=es&source=en');
  await expect(page.locator('#header-menu .header-settings')).toHaveCount(1);
  await expect(page.locator('#site-menu')).toBeHidden();
  await page.locator('#header-more').click();
  const menu = page.locator('#header-menu');
  const dark = menu.getByRole('switch', { name: 'Dark' });
  await expect(dark).toBeVisible();
  await dark.click();
  // Flipped where it is: the menu stays open, and the page is dark.
  await expect(menu).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark');
});

test('a phone screen can be a lock screen for a level, and Off puts the card back', async ({ page }) => {
  // Once per test, not per page: the reload below asks whether the override was kept.
  await page.addInitScript(() => {
    if (sessionStorage.getItem('cleared')) return;
    localStorage.clear();
    sessionStorage.setItem('cleared', '1');
  });
  await page.goto('/customize.html?target=zh-Hans&source=en');
  await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });
  const lock = field(page, 'Lock screen');
  // A card for paper has no lock screen to be.
  await expect(lock).toBeHidden();
  await page.getByRole('radio', { name: 'Phone screen' }).click();
  await expect(lock).toBeVisible();
  await expect(lock.getByRole('radio', { name: 'Off' })).toHaveAttribute('aria-checked', 'true');
  const before = await settledCounts(page);
  const section = (/** @type {string} */ name) => page.locator('.tree > li', { hasText: name }).locator('summary input').first();

  await lock.getByRole('radio', { name: 'Beginner' }).click();
  await expect(page.locator('#status')).toContainText('Faces: 1', { timeout: 90_000 });
  const beginner = await settledCounts(page);
  // A handful of rows, the beginner's sections on and the rest off.
  expect(beginner.included).toBeLessThan(20);
  await expect(section('Social + basics')).toBeChecked();
  await expect(section('Introductions')).not.toBeChecked();
  await expect(section('Conditions + medication')).not.toBeChecked();

  // Another level is another set of sections, on the same one face.
  await lock.getByRole('radio', { name: 'Advanced' }).click();
  await expect(section('Conditions + medication')).toBeChecked({ timeout: 90_000 });
  await expect(section('Social + basics')).not.toBeChecked();

  // Kept with the card, and so is what it set aside.
  await page.reload();
  await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });
  await expect(lock.getByRole('radio', { name: 'Advanced' })).toHaveAttribute('aria-checked', 'true');
  await lock.getByRole('radio', { name: 'Off' }).click();
  await expect.poll(async () => (await settledCounts(page)).included, { timeout: 90_000 }).toBe(before.included);
  await expect(section('Introductions')).toBeChecked();
});

test.describe('saved cards', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      if (sessionStorage.getItem('cleared')) return;
      localStorage.clear();
      sessionStorage.setItem('cleared', '1');
    });
  });

  /** The settings, opened, and the saved-cards dialog from them. @param {import('@playwright/test').Page} page */
  const settings = async (page) => {
    await page.locator('#site-menu').click();
    return page.locator('dialog.site-settings');
  };

  test('a card saved under a name loads again, exports what differs, and imports back', async ({ page }) => {
    await page.goto(STUDIO);
    await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });
    await page.getByRole('radio', { name: 'Phone screen' }).click();
    await expect(page.locator('#status')).toContainText('Faces', { timeout: 90_000 });
    await expect(page.locator('#status')).not.toContainText('Faces: 8');
    let box = await settings(page);
    await box.getByRole('button', { name: 'Save this card' }).click();
    await page.locator('dialog.cards-name input').fill('For the phone');
    await page.locator('dialog.cards-name').getByRole('button', { name: 'Save' }).click();
    await expect(box.locator('.saved-cards-block [role=status]')).toHaveText(/Saved as .+For the phone/);
    await box.locator('.dialog-head .speaker-close').click();

    // Something else, then back to the saved card.
    await page.getByRole('radio', { name: '7×5in' }).click();
    await expect(page.locator('#status')).toContainText('Faces: 8', { timeout: 90_000 });
    box = await settings(page);
    await box.getByRole('button', { name: 'Load a saved card…' }).click();
    const list = page.locator('dialog.saved-cards');
    const card = list.locator('.saved-card', { hasText: 'For the phone' });
    // What it is, without opening it: the pair, its size and its faces.
    await expect(card).toContainText(/Simplified Chinese\W* to \W*English/);
    await expect(card).toContainText('2.5 × 5.5 in');

    // Exported, it is the card's own decisions and not the defaults it shares with every card.
    const download = page.waitForEvent('download');
    await card.getByRole('button', { name: 'Export' }).click();
    const file = await (await download).path();
    const text = (await import('node:fs')).readFileSync(file, 'utf8');
    const exported = JSON.parse(text);
    expect(exported.kind).toBe('wanderwart-card');
    expect(exported.card.target).toBe('zh-Hans');
    expect(exported.card.spec.geometry.pageW).toBe(180);
    expect(Object.keys(exported.card.spec)).not.toContain('selection');
    expect(Object.keys(exported.card.spec)).not.toContain('themeId');
    expect(Object.keys(exported.card.spec)).not.toContain('paper');

    await card.getByRole('button', { name: 'Load' }).click();
    await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });
    // The studio opens on it: the phone's shape, which the face carries as its aspect.
    await expect.poll(() => page.locator('.face.focused')
      .evaluate((el) => Number(getComputedStyle(el).getPropertyValue('--face-aspect'))), { timeout: 90_000 })
      .toBeCloseTo(180 / 396, 2);

    // Imported, it is a second card of the same name.
    box = await settings(page);
    await box.getByRole('button', { name: 'Load a saved card…' }).click();
    await list.locator('input[type=file]').setInputFiles({ name: 'card.json', mimeType: 'application/json', buffer: Buffer.from(text) });
    await expect(list.locator('[role=status]')).toHaveText(/Imported .+For the phone/);
    await expect(list.locator('.saved-card', { hasText: 'For the phone' })).toHaveCount(2);
    // And a file that is not a card is refused, saying why.
    await list.locator('input[type=file]').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"kind":"other"}') });
    await expect(list.locator('[role=status]')).toContainText('Not imported');
    await expect(list.locator('.saved-card')).toHaveCount(2);
  });

  test('the recycle bin restores and deletes, and forgets a card after two weeks', async ({ page }) => {
    // Two cards already saved: one binned yesterday, one binned fifteen days ago.
    await page.addInitScript(() => {
      if (localStorage.getItem('plg.cards')) return;
      const card = (/** @type {string} */ id, /** @type {string} */ name, /** @type {number|undefined} */ binned) => ({
        id, name, at: Date.now() - 20 * 86_400_000, target: 'zh-Hans', source: 'en', spec: {},
        finish: { mode: '', flip: 'short-edge' }, dpi: 600,
        summary: { sections: 2, items: 9, faces: 1, width: 180, height: 396 }, binned,
      });
      localStorage.setItem('plg.cards', JSON.stringify([
        card('a', 'Kept', undefined), card('b', 'Binned', Date.now() - 86_400_000),
        card('c', 'Long gone', Date.now() - 15 * 86_400_000),
      ]));
    });
    await page.goto(STUDIO);
    await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });
    const box = await settings(page);
    await box.getByRole('button', { name: 'Load a saved card…' }).click();
    const list = page.locator('dialog.saved-cards');
    await expect(list.locator('.saved-card')).toHaveText([/Kept/]);
    await list.getByRole('button', { name: 'Recycle bin (1)' }).click();
    await expect(list.locator('.saved-card')).toHaveText([/Binned/]);
    await expect(list.locator('.saved-card')).toContainText('Deleted for good on');
    await list.getByRole('button', { name: 'Restore' }).click();
    await expect(list.locator('.saved-card')).toHaveCount(0);
    await list.getByRole('button', { name: 'Back to saved cards' }).click();
    await expect(list.locator('.saved-card')).toHaveCount(2);
    await list.getByRole('button', { name: /^Move .+Kept.+ to the recycle bin$/ }).click();
    await list.getByRole('button', { name: 'Recycle bin (1)' }).click();
    await list.getByRole('button', { name: /^Delete .+Kept.+ for good$/ }).click();
    await expect(list).toContainText('The recycle bin is empty.');
    const held = await page.evaluate(() => JSON.parse(localStorage.getItem('plg.cards') ?? '[]').map((c) => c.name));
    expect(held).toEqual(['Binned']);
  });
});

test('a saved card naming a paper the registry no longer has still opens, on the default paper', async ({ page }) => {
  // `paperSpec` refuses an unknown preset, so a renamed preset or an imported card's
  // made-up one used to stop the studio from opening that pair at all.
  await page.addInitScript(() => localStorage.setItem('plg.studio.ja__en',
    JSON.stringify({ spec: { target: 'ja', source: 'en', paper: { presetId: 'no-such-paper' } } })));
  await page.goto('/customize.html?target=ja&source=en');
  await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });
  await expect(page.locator('body')).not.toContainText('Something went wrong');
});
