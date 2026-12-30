// node --test shared/tests/tool-nav.browser.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import { openPage } from '../../scripts/landing-art/browser.mjs';
import { APPS, GROUPS, sitePath } from '../site-map.js';

test('direct help links open and focus the destination explanation', async () => {
  const app = await openPage('intuitions/#tool-help');
  try {
    await app.page.waitForFunction(() => document.activeElement?.tagName === 'SUMMARY');
    assert.equal(await app.page.locator('#tool-help').evaluate((/** @type {HTMLDetailsElement} */ el) => el.open), true);
    await app.page.keyboard.press('Enter');
    assert.equal(await app.page.locator('#tool-help').evaluate((/** @type {HTMLDetailsElement} */ el) => el.open), false);
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('Palette keeps its native help button and returns focus after closing', async () => {
  const app = await openPage('color-optimization/');
  try {
    const help = app.page.locator('#scientific-summary-btn');
    assert.equal(await app.page.locator('.tool-nav [data-tool-help]').count(), 0);
    await help.focus();
    await app.page.keyboard.press('Enter');
    await app.page.locator('#scientific-summary-dialog').waitFor({ state: 'visible' });
    await app.page.keyboard.press('Escape');
    await app.page.waitForFunction(() => document.activeElement?.id === 'scientific-summary-btn');
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('native names match the path type, and help stays beside its title when the header wraps', async () => {
  const run = await openPage('color-optimization/');
  try {
    const base = new URL('/', run.page.url());
    for (const [path, name] of [
      ['color-optimization/', '.site-path [aria-current="page"]'], ['layout-gui/', 'header h1'],
      ['sankey/', 'header h1 span'], ['stretch-snack/', 'header h1 strong'],
      ['agent-bar/', '.demo-kind'], ['motrpac-alphabet/', '.site-path [aria-current="page"]'],
    ]) {
      await run.page.goto(new URL(path, base).href);
      await run.page.locator('.site-path > ol').waitFor();
      for (const width of [1440, 390, 320]) {
        await run.page.setViewportSize({ width, height: 800 });
        const size = await run.page.locator('.site-path > ol a').first().evaluate(el => getComputedStyle(el).fontSize);
        assert.equal(size, '14px');
        assert.equal(await run.page.locator(name).first().evaluate(el => getComputedStyle(el).fontSize), size, path);
        const group = run.page.locator('.path-name-help');
        if (await group.count()) {
          const title = await group.locator(':scope > :first-child').boundingBox();
          const help = await group.locator('button').boundingBox();
          assert.ok(title && help && Math.abs(help.x - title.x - title.width) <= 10
            && Math.abs(help.y + help.height / 2 - title.y - title.height / 2) <= 1, path);
        }
        const header = run.page.locator('header').first();
        assert.ok(await header.evaluate(el => el.scrollWidth <= el.clientWidth + 1), path);
      }
    }
  } finally { await run.close(); }
});

test('native headers keep their controls without an extra collection row', async () => {
  const app = await openPage('layout-gui/');
  try {
    const origin = new URL('/', app.page.url()).href;
    for (const path of ['layout-gui/', 'color-optimization/', 'b64/', 'agendamatic/', 'name-tags/', 'intuitions/threshold-model/', 'pocket-language-guide/']) {
      for (const width of [1440, 390]) {
        await app.page.setViewportSize({ width, height: 900 });
        await app.page.goto(origin + path);
        assert.equal(await app.page.locator('.tool-nav').count(), 0, `${path} at ${width}px has no added link row`);
        const overflow = await app.page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
        assert.equal(overflow, false, `${path} at ${width}px fits the viewport`);
        if (path === 'layout-gui/') {
          assert.equal(await app.page.locator('#helpBtn').count(), 1);
          assert.equal(await app.page.locator('.tool-nav [data-tool-help]').count(), 0);
        }
        if (path === 'pocket-language-guide/' && width === 390) {
          const row = await app.page.locator('.gallery-header-controls').evaluate((/** @type {HTMLElement} */ el) => {
            const brand = el.querySelector('.brand')?.getBoundingClientRect();
            const menu = el.querySelector('#site-menu')?.getBoundingClientRect();
            return !!brand && !!menu && Math.abs(brand.top - menu.top) < 8;
          });
          assert.ok(row, 'Wanderwart keeps its native brand, language picker and menu on one row');
        }
      }
    }
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('b64 Enter on help preserves native keyboard behavior when decoded links are available', async () => {
  const app = await openPage('b64/');
  try {
    await app.page.locator('#source').fill('aHR0cHM6Ly9leGFtcGxlLmNvbS8=');
    await app.page.locator('#links a').first().waitFor();
    await app.page.locator('#tool-help summary').focus();
    await app.page.keyboard.press('Enter');
    assert.equal(await app.page.locator('#tool-help').evaluate((/** @type {HTMLDetailsElement} */ el) => el.open), true);
    assert.equal(app.page.context().pages().length, 1);
    await app.page.keyboard.press('Enter');
    assert.equal(await app.page.locator('#tool-help').evaluate((/** @type {HTMLDetailsElement} */ el) => el.open), false);
    assert.equal(app.page.context().pages().length, 1);
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

// Travel Prompt's actions (Tutorial and theme) may wrap below the title, since its words never shrink to marks.
test('travel tools keep the path and title on one line on a small phone, with the theme beside it or wrapped below, never clipped', async () => {
  const app = await openPage('stretch-snack/', {width: 320, height: 720, touch: true});
  try {
    const directory = new URL('/', app.page.url()).href;
    for (const [path, actionsMayWrap] of /** @type {[string, boolean][]} */ ([['stretch-snack/', false], ['travel-prompt/', true]])) {
      await app.page.goto(new URL(path, directory).href);
      const home = app.page.getByRole('navigation', {name: 'Breadcrumb'}).getByRole('link', {name: 'vetr.dev'});
      await home.waitFor();
      const fits = await app.page.locator('header').first().evaluate((/** @type {HTMLElement} */ el, /** @type {boolean} */ mayWrap) => {
        const box = (/** @type {string} */ selector) => /** @type {Element} */ (el.querySelector(selector)).getBoundingClientRect();
        const h1 = /** @type {HTMLElement} */ (el.querySelector('h1')), title = h1.getBoundingClientRect();
        const path = box('.site-path'), theme = box('#theme-toggle');
        const besideTitle = title.right <= theme.left, belowTitle = mayWrap && theme.top >= title.bottom - 1;
        return title.height < 1.6 * parseFloat(getComputedStyle(h1).lineHeight)
          && path.right <= title.left && (besideTitle || belowTitle) && theme.left >= 0 && theme.right <= innerWidth;
      }, actionsMayWrap);
      assert.ok(fits, path);
      await home.focus();
      await app.page.keyboard.press('Enter');
      await app.page.waitForURL(directory);
    }
  } finally {await app.close();}
});

// ---------- The site path ----------

const ROOT = new URL('../../', import.meta.url);
const read = (/** @type {string} */ path) => readFile(new URL(path, ROOT), 'utf8');
/** The file a site address is served from. @param {string} path */
const fileOf = (path) => path.replace(/^\//, '') + (path.endsWith('/') ? 'index.html' : '');

test('the site map lists every landing card, in its group and order, at an address that exists', async () => {
  const landing = await read('index.html');
  const cards = [...landing.matchAll(/<li data-mosaic-key="([^"]+)" data-category="([^"]+)"[^>]*>\s*<a class="project-card"(?: id="[^"]*")? href="([^"]+)"/g)]
    .map(([, key, group, href]) => ({ key, group, href }));
  assert.ok(cards.length > 20, 'the card pattern still matches the landing page');
  assert.deepEqual(APPS.map(({ key, group, path }) => ({ key, group, href: path })), cards);
  for (const [key, group] of Object.entries(GROUPS)) {
    assert.match(landing, new RegExp(`data-category="${key}" id="${group.href.slice(2)}"`), `${group.name} has its anchor`);
  }
  for (const app of APPS) {
    for (const path of [app.path, ...(app.aliases ?? []), ...(app.pages ?? []).map((page) => page.path)]) {
      await access(new URL(fileOf(path), ROOT));
    }
  }
});

test('each mapped page carries the path element, and Sankey serves current copies', async () => {
  for (const app of APPS) {
    for (const path of [app.path, ...(app.pages ?? []).map((page) => page.path)]) {
      const html = await read(fileOf(path));
      assert.equal(html.match(/<nav class="site-path" aria-label="Breadcrumb"/g)?.length, 1, path);
      assert.match(html, /tool-nav\.js"|collection-nav\.js"/, `${path} loads the path script`);
      for (const [, declared] of html.matchAll(/class="site-path"[^>]*data-app="([^"]+)"/g)) {
        assert.ok(APPS.some((entry) => entry.key === declared), `${path} declares a mapped app`);
      }
    }
  }
  for (const [source, copy] of [
    ['shared/tool-nav.js', 'sankey/js/tool-nav.js'], ['shared/tool-nav.css', 'sankey/css/tool-nav.css'],
    ['shared/site-map.js', 'sankey/js/site-map.js'], ['shared/probit.svg', 'sankey/css/probit.svg'],
  ]) {
    assert.equal(await read(copy), await read(source), `copy ${source} to ${copy}`);
  }
});

test('the site map finds a page by address or by declaration', () => {
  const names = (/** @type {ReturnType<typeof sitePath>} */ trail) => trail?.map((segment) => `${segment.name} ${segment.href}`);
  assert.deepEqual(names(sitePath({ pathname: '/helix/index.html' })),
    ['vetr.dev /', 'Art /#art', 'Laser Cutter /lasercutter/', 'Helix and Braid /helix/']);
  assert.deepEqual(names(sitePath({ pathname: '/media-ratings/' })), names(sitePath({ pathname: '/rating-prediction/' })));
  assert.deepEqual(names(sitePath({ pathname: '/cfo-salary-benchmark/', app: 'ceo-salary-benchmark' })),
    ['vetr.dev /', 'Everyday tools /#everyday', 'Nonprofit Salary Benchmark /ceo-salary-benchmark/']);
  assert.equal(sitePath({ pathname: '/index.html' }), null, 'a standalone copy is outside the map');
  assert.throws(() => sitePath({ app: 'nowhere' }), /No app "nowhere"/);
});

/**
 * The header's path and every other control in it, for one viewport.
 * @param {any} page
 */
function pathLayout(page) {
  return page.evaluate(() => {
    const nav = /** @type {HTMLElement} */ (document.querySelector('nav.site-path'));
    const header = /** @type {HTMLElement} */ (nav.closest('header, .page-title, .menu-bar, .topbar'));
    const shown = (/** @type {Element} */ el) => { const box = el.getBoundingClientRect(); return box.width > 1 && box.height > 1 && getComputedStyle(el).visibility !== 'hidden'; };
    const controls = [...header.querySelectorAll('a, button, select, input, summary, h1, [aria-current]')].filter((el) => shown(el) && !el.closest('[popover], .site-path-native, [aria-hidden="true"]'));
    const ours = controls.filter((el) => nav.contains(el)), theirs = controls.filter((el) => !nav.contains(el));
    // What is drawn, not the larger touch targets that reach into the margins around the path.
    const drawnBox = (/** @type {Element} */ el) => {
      const face = el.querySelector('.site-path-more-face');
      if (face) return face.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(el);
      return range.getBoundingClientRect();
    };
    const overlaps = [];
    for (const a of ours) for (const b of theirs) {
      const p = drawnBox(a), q = b.getBoundingClientRect();
      if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 0.5 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 0.5) overlaps.push(`${a.textContent?.trim()} × ${b.id || b.textContent?.trim().slice(0, 30)}`);
    }
    const box = nav.getBoundingClientRect(), list = /** @type {HTMLElement} */ (nav.querySelector('ol')).getBoundingClientRect();
    const others = theirs.map((el) => el.getBoundingClientRect());
    return {
      visible: shown(nav) && box.left >= 0 && box.top >= header.getBoundingClientRect().top - 1,
      // Top left: nothing else in the header starts above-left of it on its first line.
      topLeft: others.every((other) => other.left >= box.left - 1 || other.top >= box.bottom - 1),
      oneLine: list.height < 2 * parseFloat(getComputedStyle(nav).fontSize) * 1.4,
      overflow: document.documentElement.scrollWidth > innerWidth + 1,
      overlaps,
      links: [...nav.querySelectorAll('ol a')].filter(shown).map((a) => `${a.textContent} ${a.getAttribute('href')}`),
      current: nav.querySelector('[aria-current="page"]')?.textContent,
      more: !!nav.querySelector('.site-path-more') && shown(/** @type {Element} */ (nav.querySelector('.site-path-more'))),
    };
  });
}

const SAMPLE = [
  ['stretch-snack/', 'stretch-snack'], ['rating-prediction/', 'media-ratings'],
  ['ceo-salary-benchmark/position-routes/cfo-salary-benchmark.html', 'ceo-salary-benchmark'],
  ['pocket-language-guide/conversation.html', 'pocket-language-guide', 'conversation'],
  ['intuitions/', 'intuitions'], ['intuitions/threshold-model/', 'intuitions', 'threshold-model'],
  ['forecast-calibration/', 'intuitions', 'forecast-calibration'], ['stan2r/', 'stan2r'],
  ['lasercutter/', 'lasercutter'], ['lasercutter/logo/', 'lasercutter', 'logo'],
  ['name-tags/', 'lasercutter', 'name-tags'], ['helix/', 'lasercutter', 'helix'], ['motrpac-alphabet/mattlab/', 'motrpac-alphabet', 'mattlab'],
];

test('the path sits top left in headers across the groups, links its trail and fits phones', async () => {
  const run = await openPage('stretch-snack/');
  try {
    const base = new URL('/', run.page.url()).href;
    for (const scheme of /** @type {const} */ (['light', 'dark'])) {
      await run.page.emulateMedia({ colorScheme: scheme });
      for (const [path, appKey, pageKey] of SAMPLE) {
        const trail = /** @type {NonNullable<ReturnType<typeof sitePath>>} */ (sitePath({ app: appKey, page: pageKey }));
        const native = await (async () => {
          await run.page.goto(base + path);
          await run.page.locator('.site-path > ol').waitFor();
          return run.page.locator('.site-path').getAttribute('data-native');
        })();
        const drawn = native === 'none' ? trail.length : native === 'app' ? 2 : trail.length - 1;
        for (const width of [1440, 390]) {
          const label = `${path} at ${width}px ${scheme}`;
          await run.page.setViewportSize({ width, height: 900 });
          await run.page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
          const layout = await pathLayout(run.page);
          assert.ok(layout.visible && layout.topLeft, `${label}: path visible at the top left`);
          assert.ok(layout.oneLine, `${label}: path on one line`);
          assert.equal(layout.overflow, false, `${label}: page fits`);
          assert.deepEqual(layout.overlaps, [], `${label}: path clear of other controls`);
          assert.equal(layout.current, trail.at(-1)?.name, `${label}: current page named`);
          const links = trail.slice(0, Math.min(drawn, trail.length - 1)).map((segment) => `${segment.name} ${segment.href}`);
          if (width === 1440) assert.deepEqual(layout.links, links, `${label}: links`);
          else assert.equal(layout.links[0], 'vetr.dev /', `${label}: vetr.dev stays`);
        }
      }
    }
    assert.deepEqual(run.errors, []);
  } finally { await run.close(); }
});

test('on a phone the folded path opens from the keyboard, lists its segments and closes back to its button', async () => {
  const run = await openPage('intuitions/threshold-model/', { width: 390, height: 800 });
  try {
    const { page } = run;
    const more = page.getByRole('button', { name: 'Show the full path' });
    const order = [];
    for (let i = 0; i < 4; i += 1) {
      await page.keyboard.press('Tab');
      order.push(await page.evaluate(() => document.activeElement?.getAttribute('aria-label') || document.activeElement?.textContent?.trim()));
    }
    const home = order.indexOf('vetr.dev');
    assert.ok(home >= 0 && home <= 1, `vetr.dev is the first stop after any skip link (${order})`);
    assert.equal(order[home + 1], 'Show the full path', 'then the fold');
    await more.focus();
    assert.equal(await more.getAttribute('aria-expanded'), 'false');
    await page.keyboard.press('Enter');
    const menu = page.locator('#site-path-menu');
    await menu.waitFor({ state: 'visible' });
    await page.waitForFunction(() => document.querySelector('.site-path-more')?.getAttribute('aria-expanded') === 'true');
    assert.deepEqual(await menu.locator('a').evaluateAll((/** @type {Element[]} */ links) => links.map((a) => `${a.textContent} ${a.getAttribute('href')}`)),
      ['Academic tools /#academic', 'Statistical Intuitions /intuitions/']);
    const box = await menu.boundingBox();
    assert.ok(box && box.x >= 0 && box.x + box.width <= 390, 'the list stays on screen');
    await page.keyboard.press('Escape');
    await menu.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => document.querySelector('.site-path-more')?.getAttribute('aria-expanded') === 'false');
    assert.equal(await page.evaluate(() => document.activeElement?.className), 'site-path-more');
    await more.click();
    await menu.getByRole('link', { name: 'Statistical Intuitions' }).click();
    await page.waitForURL(/\/intuitions\/$/);
    assert.deepEqual(run.errors, []);
  } finally { await run.close(); }
});

test('workspace and header content reach both gutters on a 4K display', async () => {
  const width = 3840;
  const app = await openPage('tools/', {width, height:2160});
  try {
    for (const [path, header, workspace] of [
      ['b64/', 'main > header', 'main'],
      ['name-tags/', '.header-row', '.name-tags-workspace'],
      ['intuitions/threshold-model/', '.header-row', 'main'],
      ['travel-prompt/', '.mast-inner', 'main'],
      ['pocket-language-guide/signs.html', '.site-header > .container', '.sign-workspace'],
      ['pocket-language-guide/conversation.html?target=zh-Hans&source=en&board=emergency', '.board-header', '.board-grid'],
    ]) {
      await app.page.goto(new URL('/'+path, app.page.url()).href);
      for (const selector of [header, workspace]) {
        const rect = await app.page.locator(selector).boundingBox();
        assert.ok(rect && rect.x >= 0 && rect.x <= 96 && rect.x + rect.width >= width - 96,
          path+' '+selector+' should span the viewport between the page gutters');
      }
      assert.equal(await app.page.evaluate(() => document.documentElement.scrollWidth), width, path);
    }
  } finally { await app.close(); }
});
