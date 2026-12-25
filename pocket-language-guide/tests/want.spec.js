// The language grid at the top of the gallery: "I speak" is answered in the site
// header, and this is the answer to "and I want to speak".
import { test, expect } from '@playwright/test';

/** The cards' languages in grid order, and which of them shares the first row. */
async function grid(page) {
  return page.evaluate(() => {
    const cards = [...document.querySelectorAll('.card')];
    const top = cards[0]?.offsetTop;
    return {
      order: cards.map((c) => c.dataset.lang),
      topRow: cards.filter((c) => c.offsetTop === top).map((c) => c.dataset.lang),
      chosen: document.querySelector('.card.chosen')?.dataset.lang ?? null,
    };
  });
}

test('the grid offers every language the cards do, in the same order', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 1100 });
  await page.goto('/');
  await expect(page.locator('.card').first()).toBeVisible();
  const buttons = await page.locator('#want .want-btn').evaluateAll(
    (nodes) => nodes.map((n) => n.getAttribute('data-lang')));
  const { order } = await grid(page);
  // One list seen twice, not two lists -- and not empty, which is the shape of a
  // selector that matches nothing and passes.
  expect(buttons.length).toBeGreaterThan(20);
  expect(buttons).toEqual(order);
  // The reader's own language is not offered, here or below.
  expect(buttons).not.toContain('en');
});

test('picking a language turns its column until that card is in the top row', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 1100 });
  await page.goto('/');
  await expect(page.locator('.card').first()).toBeVisible();
  const start = await grid(page);
  expect(start.chosen).toBe(null);

  // Something known to be well below the first row, so the test is not vacuous.
  const pick = start.order[start.order.length - 3];
  expect(start.topRow).not.toContain(pick);
  const columns = start.topRow.length;
  const from = start.order.indexOf(pick);

  await page.locator(`#want .want-btn[data-lang="${pick}"]`).click();
  await page.waitForTimeout(800);
  const after = await grid(page);

  expect(after.chosen).toBe(pick);
  expect(after.topRow).toContain(pick);
  // **Only that card's column moved.** Sorting it to the front instead would
  // displace every card after it; the grid is alphabetical and that is worth
  // keeping, so every other column has to be untouched.
  for (let i = 0; i < start.order.length; i += 1) {
    if (i % columns === from % columns) continue;
    expect(after.order[i], `column ${i % columns} should not have moved`)
      .toBe(start.order[i]);
  }
  // And the column it did move stayed a rotation of itself rather than a reshuffle.
  const before = [];
  const now = [];
  for (let i = from % columns; i < start.order.length; i += columns) {
    before.push(start.order[i]);
    now.push(after.order[i]);
  }
  expect(now.length).toBeGreaterThan(1);
  expect([...now].sort()).toEqual([...before].sort());
  expect(now[0]).toBe(pick);

  // The card has to be somewhere a reader can see it, which is the whole point.
  const box = await page.locator('.card.chosen').boundingBox();
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeLessThan(1100);

  // Exactly one button reads as pressed.
  await expect(page.locator('#want .want-btn[aria-pressed="true"]')).toHaveCount(1);
  await expect(page.locator(`#want .want-btn[data-lang="${pick}"]`))
    .toHaveAttribute('aria-pressed', 'true');
});

test('the reorder still happens for a reader who has asked for less motion', async ({ page }) => {
  // The travel is an explanation, not the mechanism: without it the card still has
  // to arrive in the top row and still has to be the one wearing the ring.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 1600, height: 1100 });
  await page.goto('/');
  await expect(page.locator('.card').first()).toBeVisible();
  const start = await grid(page);
  const pick = start.order[start.order.length - 3];
  await page.locator(`#want .want-btn[data-lang="${pick}"]`).click();
  const after = await grid(page);
  expect(after.chosen).toBe(pick);
  expect(after.topRow).toContain(pick);
});

/**
 * Fold the picker by choosing, then scroll until its bar sits just under the header,
 * which is where a reader who has scrolled on finds it.
 * @param {import('@playwright/test').Page} page
 */
async function scrolledToBar(page) {
  await page.goto('/');
  await expect(page.locator('.card').first()).toBeVisible();
  await page.locator('#want .want-btn').first().click();
  await expect(page.locator('#want-toggle')).toHaveAttribute('aria-expanded', 'false');
  await page.evaluate(() => {
    const header = /** @type {HTMLElement} */ (document.querySelector('.site-header')).getBoundingClientRect().bottom;
    scrollBy(0, /** @type {HTMLElement} */ (document.getElementById('want-toggle')).getBoundingClientRect().top - header - 4);
  });
}

test('opening the picker from further down grows it downward from its bar', async ({ page }) => {
  // Opening held the first card in view in place, which scrolled the page on by the
  // grid's height and slid the grid up under the bar: only its last row showed.
  await page.setViewportSize({ width: 1600, height: 900 });
  await scrolledToBar(page);
  const bar = await page.locator('#want-toggle').boundingBox();
  if (!bar) throw new Error('no toggle on screen');
  await page.mouse.click(bar.x + 20, bar.y + bar.height / 2);
  await expect(page.locator('#want-toggle')).toHaveAttribute('aria-expanded', 'true');
  const after = await page.locator('#want-toggle').boundingBox();
  const first = await page.locator('#want .want-btn').first().boundingBox();
  expect(Math.abs((after?.y ?? 0) - bar.y)).toBeLessThanOrEqual(2);
  expect(first?.y).toBeGreaterThanOrEqual(bar.y + bar.height - 1);
  expect(first?.y).toBeLessThan(900);
});

test('a language picked further down comes to the first row on screen, and the page stays put', async ({ page }) => {
  // Into the grid's first row, the card went wherever that row was -- half under the
  // header, once the grid had folded above it.
  await page.setViewportSize({ width: 1600, height: 900 });
  await scrolledToBar(page);
  const bar = await page.locator('#want-toggle').boundingBox();
  if (!bar) throw new Error('no toggle on screen');
  await page.mouse.click(bar.x + 20, bar.y + bar.height / 2);
  const { order } = await grid(page);
  const pick = order[order.length - 1];
  await page.locator(`#want .want-btn[data-lang="${pick}"]`).click();
  await expect(page.locator('#want-toggle')).toHaveAttribute('aria-expanded', 'false');
  await page.waitForTimeout(800);
  const placed = await page.evaluate(() => {
    const header = /** @type {HTMLElement} */ (document.querySelector('.site-header')).getBoundingClientRect().bottom;
    const cards = [...document.querySelectorAll('#gallery .card')];
    const firstWhole = cards.find((c) => c.getBoundingClientRect().top >= header && c.getBoundingClientRect().bottom <= innerHeight);
    const chosen = /** @type {HTMLElement} */ (document.querySelector('.card.chosen'));
    return {
      chosen: chosen.dataset.lang,
      top: chosen.getBoundingClientRect().top, bottom: chosen.getBoundingClientRect().bottom,
      rowTop: firstWhole?.getBoundingClientRect().top, header, scrollY,
    };
  });
  expect(placed.chosen).toBe(pick);
  // Wholly on screen, in the first whole row.
  expect(placed.top).toBeGreaterThanOrEqual(placed.header);
  expect(placed.bottom).toBeLessThanOrEqual(900);
  expect(placed.top).toBe(placed.rowTop);
});

test('the gallery uses the viewport without touching its edges', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1000 });
  await page.goto('/');
  await expect(page.locator('.card').first()).toBeVisible();
  const { gap, columns, headerGap } = await page.evaluate(() => {
    const g = document.getElementById('gallery').getBoundingClientRect();
    const brand = document.querySelector('.brand').getBoundingClientRect();
    const cards = [...document.querySelectorAll('.card')];
    const top = cards[0].offsetTop;
    return {
      gap: Math.round(g.left),
      columns: cards.filter((c) => c.offsetTop === top).length,
      headerGap: Math.round(brand.left),
    };
  });
  // Inset, but not the 370px of nothing that a 1180px cap left on each side.
  expect(gap).toBeGreaterThan(8);
  expect(gap).toBeLessThan(220);
  // The header is capped the same way, or the brand sits inboard of the cards it
  // labels -- the mistake `.container-wide` was added to fix on the studio.
  expect(Math.abs(headerGap - gap)).toBeLessThan(4);
  // Six across at this width rather than the four a 1180px cap gave.
  expect(columns).toBeGreaterThanOrEqual(5);
});

test('the intro stacks before its two columns get too narrow to read', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 1000 });
  await page.goto('/');
  await expect(page.locator('.card').first()).toBeVisible();
  const stacked = await page.evaluate(() => {
    const h1 = document.querySelector('h1').getBoundingClientRect();
    const want = document.getElementById('want').getBoundingClientRect();
    return want.top >= h1.bottom;
  });
  expect(stacked, 'the language grid should sit below the heading, not beside it')
    .toBe(true);
});

test('a language ICU has never heard of is still named in the reader’s own script', async ({ page }) => {
  // Klingon and Quenya printed their English exonyms on all fifty interface
  // languages. `languageName` asks `Intl.DisplayNames` and falls back to the
  // registry's `exonym_en`, and Chromium's ICU answers a bare `tlh` for *every*
  // locale -- so `fallback: 'none'` gives null and English is what is left. Node's
  // fuller ICU does know them, which is why this only ever showed in a browser and
  // no test caught it.
  //
  // `language-names.csv` is the only place that knows the answer, so the gallery
  // now loads it: 29KB gzipped against a pack index an order of magnitude bigger on
  // the same page.
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.goto('/');
  await expect(page.locator('.card').first()).toBeVisible();
  const { pickReader } = await import('./controls.js');
  await pickReader(page, '日本語');
  await page.waitForFunction(() => document.documentElement.lang === 'ja');
  await expect(page.locator('.card[data-lang="tlh"] .card-name')).toHaveText('クリンゴン語');
  await expect(page.locator('.card[data-lang="qya"] .card-name')).toHaveText('クウェンヤ');
  // The picker grid reads the same function, so it comes along.
  await expect(page.locator('#want .want-btn[data-lang="tlh"] .want-name'))
    .toHaveText('クリンゴン語');

  // Not vacuous in the other direction either: a language ICU *does* know must
  // still come from ICU, because the registry's column is inflected for the
  // "I do not speak {target}" frame and would put a case form in a title.
  await expect(page.locator('.card[data-lang="ru"] .card-name')).toHaveText('ロシア語');
});

test('a card is headed with the language, not with "in the language"', async ({ page }) => {
  // The registry's `name` is the form the sentence slot needs, so Russian carries
  // `клингонском` -- the prepositional of `на {target}` -- and Polish `po
  // klingońsku`. For the fifty languages ICU knows that never surfaced, because
  // `languageName` asks ICU first and gets the nominative. For the two it does not,
  // the registry *is* the answer, and the Klingon card came out headed
  // `клингонском`: "in Klingon", on a card whose neighbours all say `английский`.
  //
  // The `title` column is the dictionary form for those cells and
  // `setLanguageNames` prefers it. `tests/language-titles.test.mjs` holds the source
  // for each one; this is the reproduction.
  await page.setViewportSize({ width: 1600, height: 1000 });
  const { pickReader } = await import('./controls.js');

  await page.goto('/');
  await expect(page.locator('.card').first()).toBeVisible();
  await pickReader(page, 'Русский');
  await page.waitForFunction(() => document.documentElement.lang === 'ru');
  await expect(page.locator('.card[data-lang="tlh"] .card-name')).toHaveText('клингонский');
  // The `#want` grid and the picker's own list read the same function.
  await expect(page.locator('#want .want-btn[data-lang="tlh"] .want-name'))
    .toHaveText('клингонский');
  // Quenya is indeclinable in Russian, so its cell is already a title and stays
  // one -- the column is sparse on purpose and an empty cell means "no change".
  await expect(page.locator('.card[data-lang="qya"] .card-name')).toHaveText('квенья');

  // Polish, where the slot form is a whole prepositional phrase rather than a case
  // ending, so the two forms share no suffix and a rule could not have derived one
  // from the other.
  await pickReader(page, 'Polski');
  await page.waitForFunction(() => document.documentElement.lang === 'pl');
  await expect(page.locator('.card[data-lang="tlh"] .card-name')).toHaveText('klingoński');
  await expect(page.locator('.card[data-lang="qya"] .card-name')).toHaveText('Quenya');
});

test('platforms without flag glyphs use bundled flag images', async ({ page }) => {
  await page.addInitScript(() => {
    const measure = CanvasRenderingContext2D.prototype.measureText;
    CanvasRenderingContext2D.prototype.measureText = function (text) {
      return { ...measure.call(this, text), width: [...text].length * 16 };
    };
  });
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.goto('/');
  await expect(page.locator('.card').first()).toBeVisible();
  await expect.poll(() => page.locator('.flags img').count()).toBeGreaterThan(20);
  await expect.poll(() => page.locator('.flags img').evaluateAll((images) =>
    images.every((img) => img instanceof HTMLImageElement && img.complete && img.naturalWidth > 0),
  )).toBe(true);
  const sources = await page.locator('.flags img').evaluateAll((images) =>
    images.map((img) => img.getAttribute('src')));
  expect(sources.every((src) => /^data\/flags\/[A-Z]{2}\.svg$/.test(src))).toBe(true);
});

test('the picker opens expanded, and its label stays above the list', async ({ page }) => {
  // Two things, and both are about the picker being what the page is for. It folds
  // itself the moment a language has been picked, which is the common case -- so
  // remembering that state meant almost every return visit opened on a page whose
  // first control was collapsed. And fifty-two buttons is more than one screen, so
  // the question they answer used to scroll off the top and leave a reader looking at
  // a wall of unlabelled languages with no visible way to fold them away.
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  const toggle = page.locator('#want-toggle');
  await expect(page.locator('#gallery')).toHaveAttribute('aria-busy', 'false');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');

  // Picking folds it. A reload within the session is the reader coming back to the
  // page, which keeps the visit as it was (`tests/gallery-return.spec.js`); a new visit
  // -- a new tab, so a new session -- opens on the question again. Which card was
  // reeled to the top row is a reordering of the visit rather than a setting, and the
  // reader's own language is the header's business.
  await page.locator('#want .want-btn[data-lang="ja"]').click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#want-chosen')).not.toBeEmpty();
  await page.reload();
  await expect(page.locator('#gallery')).toHaveAttribute('aria-busy', 'false');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  const visit = await page.context().newPage();
  await visit.setViewportSize({ width: 1280, height: 800 });
  await visit.goto('/');
  await expect(visit.locator('#gallery')).toHaveAttribute('aria-busy', 'false');
  await expect(visit.locator('#want-toggle')).toHaveAttribute('aria-expanded', 'true');

  // Stuck under the site header, whose height is not a constant and so is published
  // by a `ResizeObserver` as `--header-h`.
  const stuck = await visit.evaluate(async () => {
    const label = /** @type {HTMLElement} */ (document.getElementById('want-toggle'));
    const header = /** @type {HTMLElement} */ (document.querySelector('.site-header'));
    scrollTo(0, Math.round(label.getBoundingClientRect().top + scrollY
      - header.getBoundingClientRect().height + 120));
    await new Promise((r) => { setTimeout(r, 120); });
    return {
      label: Math.round(label.getBoundingClientRect().top),
      under: Math.round(header.getBoundingClientRect().bottom),
      published: getComputedStyle(document.documentElement).getPropertyValue('--header-h'),
    };
  });
  expect(stuck.published).toMatch(/^\d+px$/);
  // Pinned to the header's lower edge rather than scrolled past it.
  expect(stuck.label).toBeGreaterThanOrEqual(stuck.under - 2);
  expect(stuck.label).toBeLessThan(stuck.under + 12);
});

test('the collage names the language of the place, not whatever sorts first', async ({ browser }) => {
  // It used to say "I speak" in whichever languages the registry listed first, which
  // is decoration that means nothing. The two signals a browser gives away do mean
  // something: what the device is set to, and — the one that actually moves when the
  // reader does — the timezone, which `data/registry/timezones.csv` turns into a
  // country and `languages.csv` turns into what is spoken there.
  const context = await browser.newContext({
    locale: 'en-US', timezoneId: 'Asia/Tokyo', viewport: { width: 1280, height: 800 },
  });
  const page = await context.newPage();
  try {
    await page.goto('/');
    await expect(page.locator('#gallery')).toHaveAttribute('aria-busy', 'false');
    const chips = () => page.evaluate(() => [...document.querySelectorAll('#reader-label .speak')]
      .map((el) => ({
        lang: el.lang,
        lead: el.classList.contains('lead'),
        shown: getComputedStyle(el).display !== 'none',
      })));

    const wide = await chips();
    // The reader's own leads and is last in source order; the guess sits beside it.
    expect(wide.at(-1)).toMatchObject({ lang: 'en', lead: true });
    expect(wide.at(-2)?.lang).toBe('ja');

    // **And it gives way from the far end.** The header is one line, so a narrower
    // screen drops the farthest labels first and keeps the nearest -- which is the
    // whole reason for ordering them by meaning rather than by sort.
    await page.setViewportSize({ width: 500, height: 844 });
    await expect.poll(async () => (await chips()).filter((c) => c.shown).length).toBeLessThan(wide.length);
    const tablet = (await chips()).filter((c) => c.shown);
    expect(tablet.map((c) => c.lang)).toContain('ja');
    expect(tablet.at(-1)).toMatchObject({ lang: 'en', lead: true });
    const order = wide.map((c) => c.lang);
    expect(tablet.map((c) => c.lang)).toEqual(order.slice(order.length - tablet.length));
  } finally {
    await context.close();
  }
});

test('the site header stays one line, even with a whole sentence to say "I speak"', async ({ browser }) => {
  // The settings button wrapped under the picker, and a long lead wrapped the collage
  // onto two lines. Ukrainian's lead is a sentence -- `Я розмовляю українською` -- so
  // it is the case that has to fit a small phone.
  for (const [reader, width] of /** @type {const} */ ([['en', 390], ['uk', 390], ['uk', 320]])) {
    const context = await browser.newContext({ viewport: { width, height: 700 } });
    await context.addInitScript((code) => localStorage.setItem('plg.reader', code), reader);
    const page = await context.newPage();
    try {
      await page.goto('/');
      await expect(page.locator('#gallery')).toHaveAttribute('aria-busy', 'false');
      const layout = await page.evaluate(() => {
        const box = (/** @type {string} */ sel) => /** @type {HTMLElement} */ (document.querySelector(sel)).getBoundingClientRect();
        const label = box('#reader-label');
        const lead = box('#reader-label .speak.lead');
        return {
          menuTop: box('#site-menu').top, brandTop: box('.site-header .brand').top,
          leadInside: lead.left >= label.left - 1 && lead.right <= label.right + 1,
          leadLines: Math.round(lead.height / parseFloat(getComputedStyle(document.querySelector('#reader-label .speak.lead')).lineHeight || '16')),
        };
      });
      expect(Math.abs(layout.menuTop - layout.brandTop), `${reader} at ${width}px`).toBeLessThan(16);
      expect(layout.leadInside, `${reader} at ${width}px: the lead overran its box`).toBe(true);
    } finally {
      await context.close();
    }
  }
});

test('folding the picker leaves what the reader was looking at where it was', async ({ page }) => {
  // Shutting the grid left the scroll position alone while everything under it moved
  // up by the grid's height, so the cards the reader was looking at were thrown up
  // the screen and the toggle went off the top of it.
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(page.locator('#gallery')).toHaveAttribute('aria-busy', 'false');
  // Leave enough scrollback for the actual grid height. Its row count changes
  // with the languages on offer, the text size and the viewport width.
  await page.evaluate(() => scrollTo(0, document.querySelector('#want').getBoundingClientRect().height));
  const firstCardTop = () => page.evaluate(() => {
    const header = /** @type {HTMLElement} */ (document.querySelector('.site-header')).getBoundingClientRect().bottom;
    const card = [...document.querySelectorAll('#gallery .card')]
      .find((c) => c.getBoundingClientRect().bottom > header);
    return { id: /** @type {HTMLElement} */ (card)?.dataset.lang, top: Math.round(/** @type {HTMLElement} */ (card).getBoundingClientRect().top) };
  });
  const before = await firstCardTop();
  const toggle = await page.locator('#want-toggle').boundingBox();
  if (!toggle) throw new Error('no toggle on screen');
  // By coordinates: a locator click would scroll the toggle into view first.
  await page.mouse.click(toggle.x + 20, toggle.y + toggle.height / 2);
  await expect(page.locator('#want-toggle')).toHaveAttribute('aria-expanded', 'false');
  const after = await firstCardTop();
  expect(after.id).toBe(before.id);
  expect(Math.abs(after.top - before.top)).toBeLessThanOrEqual(2);
  expect(await page.evaluate(() => document.querySelector('#gallery').getAnimations().length)).toBe(0);
});

test('folding near the page top eases only the distance beyond the available scrollback', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/');
  await expect(page.locator('#gallery')).toHaveAttribute('aria-busy', 'false');
  for (const reduce of [false, true]) {
    await page.emulateMedia({ reducedMotion: reduce ? 'reduce' : 'no-preference' });
    const result = await page.evaluate(() => {
      const toggle = document.querySelector('#want-toggle');
      const gallery = document.querySelector('#gallery');
      if (toggle.getAttribute('aria-expanded') === 'false') toggle.click();
      scrollTo(0, 250);
      const top = () => gallery.querySelector('.card').getBoundingClientRect().top;
      const before = top();
      toggle.click();
      const animations = gallery.getAnimations();
      const start = top();
      for (const a of animations) a.finish();
      return { before, start, end: top(), scrollY, count: animations.length };
    });
    expect(result.scrollY).toBe(0);
    expect(result.end).toBeLessThan(result.before);
    expect(result.count).toBe(reduce ? 0 : 1);
    expect(Math.abs(result.start - (reduce ? result.end : result.before))).toBeLessThanOrEqual(2);
  }
});

test('on a phone, scrolling past the picker and back never moves the page under the reader', async ({ page }) => {
  // The grid folds once the scroll has taken all of it under the header. Folding gave
  // up its room, so everything under it moved up by the grid's height mid-scroll --
  // the page jumping at the bottom of "I want to speak", and again on the way back.
  // Scrolled a step at a time, as a finger does, the first card moves with every step.
  await page.setViewportSize({ width: 390, height: 760 });
  await page.goto('/');
  await expect(page.locator('#gallery')).toHaveAttribute('aria-busy', 'false');
  const toggle = page.locator('#want-toggle');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const look = () => page.evaluate(() => ({
    y: scrollY, card: /** @type {HTMLElement} */ (document.querySelector('#gallery .card')).getBoundingClientRect().top,
  }));
  let last = await look();
  for (const step of [...Array(20).fill(40), ...Array(20).fill(-40)]) {
    await page.evaluate((by) => scrollBy(0, by), step);
    const now = await look();
    expect(Math.abs((now.card - last.card) + (now.y - last.y))).toBeLessThanOrEqual(1);
    last = now;
    // Folded at the far end, and unfolded again by the way back.
    if (now.y === 800) await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  }
  expect(last.y).toBe(0);
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
});

test('the grid fades into its own background while there is more of it, and not at its end', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 760 });
  await page.goto('/');
  await expect(page.locator('#gallery')).toHaveAttribute('aria-busy', 'false');
  const grid = page.locator('#want');
  await expect(grid).not.toHaveClass(/want-grid-end/);
  expect(await grid.evaluate((el) => getComputedStyle(el, '::after').backgroundImage)).toContain('linear-gradient');
  await grid.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await expect(grid).toHaveClass(/want-grid-end/);
});

test('on a phone the floating bar drops the grid down, without leaving the cards', async ({ page }) => {
  // Opening it scrolled back up to where the grid lives, which lost the reader's
  // place among the cards; it opens under the bar instead, and shuts where it opened.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('#gallery')).toHaveAttribute('aria-busy', 'false');
  await page.evaluate(() => scrollTo(0, 1500));
  await expect(page.locator('.want')).toHaveClass(/want-floating/);
  const toggle = page.locator('#want-toggle');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  const y = () => page.evaluate(() => Math.round(scrollY));
  const at = await y();
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#want')).toBeInViewport();
  expect(await y()).toBe(at);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(await y()).toBe(at);
});

test('a name that wraps leaves the rest of its row centred, not hanging from the top', async ({ page }) => {
  // A row is as tall as its tallest button, and "Simplified Chinese" takes two lines at
  // a phone's width: its neighbours were stretched to match and kept their badge and
  // name at the top, 6px from it and 20px from the bottom.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('#gallery')).toHaveAttribute('aria-busy', 'false');
  const gaps = await page.evaluate(() => {
    /** @type {Map<number, HTMLElement[]>} */ const rows = new Map();
    for (const b of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll('#want .want-btn'))) {
      const top = Math.round(b.getBoundingClientRect().top);
      rows.set(top, [...(rows.get(top) ?? []), b]);
    }
    const lines = (/** @type {HTMLElement} */ b) => {
      const name = /** @type {HTMLElement} */ (b.querySelector('.want-name'));
      return Math.round(name.getBoundingClientRect().height / parseFloat(getComputedStyle(name).lineHeight));
    };
    return [...rows.values()].filter((row) => row.some((b) => lines(b) > 1)).flat().map((b) => {
      const box = b.getBoundingClientRect();
      return {
        lang: b.dataset.lang,
        above: /** @type {HTMLElement} */ (b.querySelector('.want-badge')).getBoundingClientRect().top - box.top,
        below: box.bottom - /** @type {HTMLElement} */ (b.querySelector('.want-name')).getBoundingClientRect().bottom,
      };
    });
  });
  // A wrapped name and at least one neighbour, or there is nothing to check.
  expect(gaps.length).toBeGreaterThan(1);
  for (const { lang, above, below } of gaps) {
    expect(Math.abs(above - below), `${lang}: ${above.toFixed(1)}px above, ${below.toFixed(1)}px below`).toBeLessThanOrEqual(1);
  }
});

test('on a phone, a grid a choice folded grows open again at the top; one the reader folded stays shut', async ({ page }) => {
  // A choice folds the grid and the page goes to the card. Coming all the way back up,
  // the bar stayed shut, which read as the grid having gone. It opens again at the very
  // top -- not on the way, among the cards -- and grows open rather than appearing,
  // because the growing is what says where it went.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('#gallery')).toHaveAttribute('aria-busy', 'false');
  const toggle = page.locator('#want-toggle');
  /** Scroll to `y` and report the grid's animations a frame or two later, while they run. */
  const scrollAndWatch = (/** @type {number} */ y) => page.evaluate(async (top) => {
    scrollTo(0, top);
    await new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(r)); });
    return document.getAnimations()
      .filter((a) => /** @type {KeyframeEffect} */ (a.effect)?.target?.id === 'want')
      .map((a) => /** @type {KeyframeEffect} */ (a.effect).getTiming().duration);
  }, y);

  await page.locator('#want .want-btn[data-lang="ja"]').click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(await scrollAndWatch(600)).toEqual([]);
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(await scrollAndWatch(0)).toEqual([180]);
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  // Still the reader's choice.
  await expect(page.locator('#want .want-btn[data-lang="ja"]')).toHaveAttribute('aria-pressed', 'true');
  // Done growing, so what is watched below is only what happens next.
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));

  // Shut by the reader's own tap, it is theirs: the top does not open it.
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await scrollAndWatch(1500);
  expect(await scrollAndWatch(0)).toEqual([]);
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
});

test('the grid a choice folded opens at the top without travelling, for a reader who asked for less motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('#gallery')).toHaveAttribute('aria-busy', 'false');
  await page.locator('#want .want-btn[data-lang="ja"]').click();
  await expect(page.locator('#want-toggle')).toHaveAttribute('aria-expanded', 'false');
  const running = await page.evaluate(async () => {
    scrollTo(0, 0);
    await new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(r)); });
    return document.getAnimations().length;
  });
  await expect(page.locator('#want-toggle')).toHaveAttribute('aria-expanded', 'true');
  expect(running).toBe(0);
});
