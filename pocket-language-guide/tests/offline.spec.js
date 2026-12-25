import { existsSync, readFileSync } from 'node:fs';
import httpServer from 'http-server';
import { test, expect } from '@playwright/test';

/**
 * How this test goes offline, which depends on the engine.
 *
 * Chromium's `setOffline` fails the network and leaves the service worker to answer,
 * which is what a phone with no signal does. Playwright's WebKit does not: under
 * `setOffline` even a `fetch` the worker should answer from its cache fails, on
 * Linux and on macOS alike -- while with the server really gone the same worker
 * serves the same fetch and the same navigation, and the board draws all twelve
 * buttons (measured, both engines). So in WebKit the page is served by a server of
 * its own and "offline" is that server stopping: a real network failure, which is
 * the thing under test, rather than an emulation that engine does not honour.
 * @param {string} browserName @param {import('@playwright/test').BrowserContext} context
 * @param {Function[]} [before] handlers for a test serving its own shell revisions
 * @returns {Promise<{base:string, goOffline:() => Promise<void>}>}
 */
async function offlineHarness(browserName, context, before = []) {
  if (browserName !== 'webkit' && !before.length) return { base: '', goOffline: () => context.setOffline(true) };
  const server = httpServer.createServer({ root: '.', cache: -1, before }).server;
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve();
    });
  });
  const { port } = server.address();
  // Also release the listener if an assertion fails before going offline.
  context.once('close', () => {
    if (!server.listening) return;
    server.close();
    server.closeAllConnections();
  });
  return {
    base: `http://127.0.0.1:${port}`,
    goOffline: () => new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
      server.closeAllConnections();
    }),
  };
}

/**
 * Whether a prerender has left `packs/` in place.
 *
 * `data/shell.json` names `packs/gallery.json`, and `sw.js` fails its install *whole*
 * rather than half -- deliberately, so a partial shell never becomes the active one.
 * So while `npm run prerender` is mid-rebuild, no worker ever takes charge, and
 * every test here that saves a pack waits out `keepOffline`'s own 120-second
 * timeout before failing. Three minutes each, for a reason that has nothing to do
 * with the code under test. Skipped with a sentence instead.
 */
const HAS_PACKS = existsSync('packs/gallery.json');
test('a saved ASL café gets its new 3D assets before the shell switches @smoke', async ({ page, context, browserName }) => {
  const { base, goOffline } = await offlineHarness(browserName, context);
  await page.goto(base + '/favicon.svg');
  await page.evaluate(async () => {
    const pack = await caches.open('plg-packs');
    await pack.put('/data/signs/ase-cafe/old-pilot.mp4', new Response('previous pilot'));
    await navigator.serviceWorker.register('/sw.js');
  });
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const saved = await page.evaluate(async () => {
    const pack = await caches.open('plg-packs');
    return (await pack.keys()).filter(request => request.url.includes('/data/signs/')).map(request => request.url);
  });
  expect(saved).toContainEqual(expect.stringContaining('/old-pilot.mp4'));
  expect(saved.filter(url => url.endsWith('.mp4') && !url.endsWith('old-pilot.mp4')), saved.join('\n')).toHaveLength(12);
  await goOffline();
  const offline = await context.newPage();
  await offline.goto(base + '/signs.html#converse');
  await offline.getByRole('button', { name:'Thank you', exact:true }).click();
  const video = offline.getByRole('dialog').locator('video');
  await offline.getByRole('button', { name:'Replay' }).click();
  await expect.poll(() => video.evaluate(v => [v.videoWidth, v.videoHeight])).toEqual([560,640]);
});

test('ASL café reopens and plays a previously unopened sign offline @smoke', async ({ page, context, browserName }) => {
  const { base, goOffline } = await offlineHarness(browserName, context);
  const url = base + '/signs.html#converse';
  await page.goto(url);
  await expect(page.locator('#offline-status')).toHaveText('Café available offline', { timeout:90_000 });
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await goOffline();
  const offline = await context.newPage();
  await offline.goto(url);
  await offline.getByRole('button', { name:'Napkin' }).click();
  const video = offline.getByRole('dialog').locator('video');
  await expect.poll(() => video.evaluate(v => v.videoWidth)).toBeGreaterThan(0);
  await offline.getByRole('button', { name:'Replay' }).click();
  await expect.poll(() => video.evaluate(v => v.currentTime)).toBeGreaterThan(0);
  await offline.getByRole('button', { name:'Close' }).click();
  await offline.getByRole('link', { name:'Cheat sheets' }).click();
  await expect(offline.getByRole('button', { name:'Save PDF' })).toBeEnabled();
});

const NEEDS_PACKS = 'packs/gallery.json is missing -- run `npm run shell`; the '
  + 'service worker cannot install without it, so no worker takes charge here';
import { faceCount } from './counts.js';
import { pickReader } from './controls.js';

/**
 * Save one pair for offline, as the settings' Before you travel saves a language: the
 * files `data/offline.json` lists for each of the two, with the faces for making
 * cards. Through the list rather than through the buttons, because what these tests
 * rest on is that the list is enough -- a card exported with the network off is the
 * proof -- and the buttons have their own test below.
 * @param {import('@playwright/test').Page} page
 * @param {string} target @param {string} source
 */
async function save(page, target, source) {
  return page.evaluate(async (codes) => {
    const { keepOffline } = await import('./ui/app.js');
    const index = await (await fetch('data/offline.json')).json();
    return keepOffline([...index.common.fonts,
      ...codes.flatMap((/** @type {string} */ code) => [...index.languages[code].files, ...index.languages[code].fonts])]);
  }, [target, source]);
}

for (const entry of ['customize.html', 'sheet.html']) {
  test(`a direct first visit to ${entry} keeps the Javanese card available offline @smoke`, async ({ page, context, browserName }) => {
    test.skip(!HAS_PACKS, NEEDS_PACKS);
    const { base, goOffline } = await offlineHarness(browserName, context);
    const url = base + '/' + entry + '?target=jv&source=en';
    await page.goto(url);
    /** @param {import('@playwright/test').Page} tab */
    const expectNames = async (tab) => {
      const words = tab.locator('.face svg').first().locator('text');
      await expect(words.filter({ hasText: /^Jawa$/ }).first()).toBeVisible();
      await expect(words.filter({ hasText: /^Inggris\?$/ }).first()).toBeVisible();
    };
    await expectNames(page);
    await page.waitForFunction(async () => navigator.serviceWorker.controller && await caches.match('data/lang/jv/social.csv'));
    await goOffline();
    const reopened = await context.newPage();
    await reopened.goto(url);
    await expectNames(reopened);
  });
}

for (const code of ['es', 'jv']) {
  test(`a direct first quiz visit keeps ${code} and reverse practice offline @smoke`, async ({ page, context, browserName }) => {
    test.skip(!HAS_PACKS, NEEDS_PACKS);
    const { base, goOffline } = await offlineHarness(browserName, context);
    const url = base + '/drill.html?target=' + code + '&source=en';
    await page.goto(url);
    await expect(page.locator('.drill-setup')).toBeVisible();
    await expect.poll(() => page.evaluate(async code => {
      if (!navigator.serviceWorker.controller) return false;
      const index = await (await caches.match('data/offline.json')).json();
      return (await Promise.all(index.languages[code].files.map(path => caches.match(path)))).every(Boolean);
    }, code)).toBe(true);
    await goOffline();
    const reopened = await context.newPage();
    await reopened.goto(url);
    await expect(reopened.locator('.drill-setup')).toBeVisible();
    await reopened.getByRole('radio', { name: 'Full-auto', exact: true }).click();
    await expect(reopened.locator('.recitation-phase')).toHaveCount(2);
  });
}

test('concurrent offline saves get distinct results', async ({ page }) => {
  await page.goto('/');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const result = await page.evaluate(async () => {
    const { keepOffline } = await import('./ui/app.js');
    return Promise.all([keepOffline(['data/lang/es/core.csv']), keepOffline(['missing-audit-file.csv'])]);
  });
  expect(result[0].ok).toBe(true);
  expect(result[0].failed).toEqual([]);
  expect(result[1].ok).toBe(false);
  expect(result[1].failed).toEqual(['missing-audit-file.csv']);
});

test('opening a cached language avoids another download until explicitly refreshed', async ({ page, context }) => {
  test.skip(!HAS_PACKS, NEEDS_PACKS);
  await page.goto('/');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  let downloads = 0;
  context.on('request', (request) => {
    if (request.serviceWorker() && new URL(request.url()).pathname === '/data/lang/de/core.csv') downloads += 1;
  });
  const read = () => page.evaluate(() => fetch('data/lang/de/core.csv').then((response) => response.text()));
  const first = await read();
  expect(first).toContain('id');
  expect(downloads).toBe(1);
  expect(await read()).toBe(first);
  expect(downloads).toBe(1);
  const refreshed = await page.evaluate(async () => (await import('./ui/app.js')).keepOffline(['data/lang/de/core.csv'], false));
  expect(refreshed.ok).toBe(true);
  expect(downloads).toBe(2);
});

test('saved serif fonts and fonts shared by languages remain usable offline', async ({ page, context }) => {
  await page.goto('/');
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  expect((await save(page, 'es', 'en')).ok).toBe(true);
  expect((await save(page, 'hi', 'mr')).ok).toBe(true);
  await page.locator('#site-menu').click();
  const settings = page.locator('dialog.speaker-settings');
  await settings.getByText('Languages on this device').click();
  const hindi = settings.locator('.travel-lang').filter({ has: page.locator('.travel-lang-name', { hasText: /^Hindi$/ }) });
  await hindi.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(hindi.getByRole('button', { name: 'Save', exact: true })).toBeVisible();
  await context.setOffline(true);
  const result = await page.evaluate(async () => {
    const { browserSheetContext } = await import('./ui/app.js');
    const { loadFontsFor } = await import('./core/sheet.js');
    const ctx = await browserSheetContext();
    await loadFontsFor(ctx, 'es', 'en', 'serif');
    const files = await loadFontsFor(ctx, 'mr', 'en');
    const rows = await fetch('data/lang/mr/core.csv');
    return { files, rows: rows.ok };
  });
  expect(result.rows).toBe(true);
  expect(result.files.some((f) => f.startsWith('deva-'))).toBe(true);
});

test('the settings save a language for offline, and delete it again', async ({ page }) => {
  test.skip(!HAS_PACKS, NEEDS_PACKS);
  await page.goto('/');
  await expect(page.locator('.card').first()).toBeVisible();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.locator('#site-menu').click();
  const settings = page.locator('dialog.speaker-settings');
  await settings.getByText('Languages on this device').click();
  // The rows alone, which is what a reader who only wants to talk takes; the faces
  // are what the exports below prove.
  await settings.getByRole('checkbox', { name: 'With the fonts for making cards' }).uncheck();
  const german = settings.locator('.travel-lang', { hasText: 'German' });
  const kept = () => page.evaluate(() => caches.match('data/lang/de/core.csv', { ignoreSearch: true }).then(Boolean));
  // What it costs is said before it is pressed.
  await expect(german.locator('.travel-lang-state')).toContainText('MB');
  await german.getByRole('button', { name: 'Save' }).click();
  await expect(german.locator('.travel-lang-state')).toContainText('Saved');
  expect(await kept()).toBe(true);
  await german.getByRole('button', { name: 'Delete' }).click();
  await expect(german.getByRole('button', { name: 'Save' })).toBeVisible();
  expect(await kept()).toBe(false);
  // And everything at once, after asking.
  await german.getByRole('button', { name: 'Save' }).click();
  await expect(german.locator('.travel-lang-state')).toContainText('Saved');
  page.once('dialog', (dialog) => dialog.accept());
  await settings.getByRole('button', { name: 'Delete all saved languages' }).click();
  await expect(german.getByRole('button', { name: 'Save' })).toBeVisible();
  expect(await kept()).toBe(false);
});

// The primary use case: abroad, no data, still needs to produce a printable file.
test('saves a language for offline, then exports with the network off', async ({ page, context }) => {
  test.skip(!HAS_PACKS, NEEDS_PACKS);
  await page.goto('/');
  await expect(page.locator('.card').first()).toBeVisible();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

  const saved = await save(page, 'zh-Hans', 'en');
  expect(saved.ok, `did not cache: ${JSON.stringify(saved.failed)}`).toBe(true);
  // `ok` is "nothing failed", which an empty list satisfies. A pair is sixteen
  // concept groups times three files plus its fonts, so the count is the part that
  // says work happened.
  expect(saved.total).toBeGreaterThan(40);

  await context.setOffline(true);
  await page.goto('/customize.html?target=zh-Hans&source=en');
  await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });
  await faceCount(page);

  const download = page.waitForEvent('download', { timeout: 180_000 });
  await page.locator('#pdf').click();
  expect((await download).suggestedFilename()).toContain('.pdf');
});

// The pair that broke: a reader whose own language is Japanese saving Chinese.
// Nobody has hand-curated zh-Hans respellings for a Japanese reader, and the
// worker used to be asked for that file anyway, 404 on it, and report a partial
// save -- leaving the button stuck on "Partly saved" with no explanation.
test('saves a pair that has no curated respellings', async ({ page, context }) => {
  test.skip(!HAS_PACKS, NEEDS_PACKS);
  await page.goto('/');
  await expect(page.locator('.card').first()).toBeVisible();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await pickReader(page, '日本語');

  // Picking a reading language switches the interface into it. The button this
  // test used to click carried that assertion, and it once asserted the English
  // string and passed for the wrong reason: the picker re-sorted the grid without
  // ever swapping the message catalogue, so a Japanese reader got a Japanese card
  // list under English chrome. The catalogue is the part worth keeping.
  await expect(page.locator('html')).toHaveAttribute('lang', 'ja');

  const saved = await save(page, 'zh-Hans', 'ja');
  // Not merely "no error": the whole point is that the file nobody curated is
  // never asked for, so nothing may be reported as failed.
  expect(saved.failed).toEqual([]);
  expect(saved.ok).toBe(true);
  expect(saved.total).toBeGreaterThan(40);

  await context.setOffline(true);
  await page.goto('/customize.html?target=zh-Hans&source=ja');
  await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });
});

// A flaky connection is the same situation as no connection, only worse: the app
// used to carry on and print a sheet quietly missing whole sections, which for a
// safety-critical artifact is worse than refusing.
for (const path of ['data/lang/ja/social.csv', 'data/fonts/cjk-jp-400.woff2']) {
  test(`a failed fetch of ${path} is reported and recovers`, async ({ page, context }) => {
    // Each first visit needs an empty cache. Route both page and worker requests
    // so a successful background download cannot bypass the simulated outage.
    const pattern = '**/' + path;
    let rejected = 0;
    await context.route(pattern, route => {
      rejected++;
      return route.fulfill({ status: 503, body: 'nope' });
    });
    await page.goto('/sheet.html?target=ja&source=en');
    await expect(page.locator('body')).toContainText('Something went wrong', { timeout: 60_000 });
    expect(rejected).toBeGreaterThan(0);
    await expect(page.locator('#faces .face')).toHaveCount(0);
    await context.unroute(pattern);
    await page.goto('/sheet.html?target=ja&source=en');
    await expect(page.locator('#faces .face').first()).toBeVisible({ timeout: 90_000 });
    await expect(page.locator('body')).not.toContainText('Something went wrong');
  });
}

for (const recovers of [true, false]) {
  test(`a shell download retries once and ${recovers ? 'recovers' : 'rejects a partial install'} @smoke`, async ({ page, context, browserName }) => {
    let attempts = 0;
    let styles = 0;
    const { base } = await offlineHarness(browserName, context, [(req, res) => {
      if (req.url === '/data/shell.json') {
        res.setHeader('Content-Type', 'application/json');
        return res.end(JSON.stringify({ files: ['data/offline.json', 'style.css', 'data/i18n/ta.json'] }));
      }
      if (req.url === '/style.css') {
        res.setHeader('Cache-Control', 'public, max-age=600');
        return res.end(++styles === 1 ? 'previous' : 'updated');
      }
      if (req.url === '/data/i18n/ta.json' && (++attempts === 1 || !recovers)) {
        res.statusCode = 503;
        return res.end('temporarily unavailable');
      }
      res.emit('next');
    }]);
    await page.goto(base + '/favicon.svg');
    const result = await page.evaluate(async () => {
      // The old deploy is still fresh in the browser's HTTP cache.
      await (await fetch('style.css')).text();
      await caches.open('plg-previous-shell');
      const registration = await navigator.serviceWorker.register('/sw.js');
      const worker = registration.installing || registration.active;
      if (!worker) throw new Error('Worker missing during install');
      while (!['activated', 'redundant'].includes(worker.state)) {
        await new Promise(resolve => worker.addEventListener('statechange', resolve, { once: true }));
      }
      return { state: worker.state, caches: await caches.keys(), saved: !!await caches.match('data/i18n/ta.json'),
        style: await (await caches.match('style.css'))?.text() };
    });
    expect(attempts).toBe(2);
    expect(styles).toBe(2); // warmup, then one revalidation, with no retry
    expect(result.style).toBe(recovers ? 'updated' : undefined);
    expect(result.state).toBe(recovers ? 'activated' : 'redundant');
    expect(result.saved).toBe(recovers);
    if (recovers) expect(result.caches).not.toContain('plg-previous-shell');
    else expect(result.caches).toEqual(['plg-previous-shell']);
  });
}

test('a saved pack survives a shell change', async ({ page, context, browserName }) => {
  test.skip(!HAS_PACKS, NEEDS_PACKS);
  // Start under a different worker and catalogue, then serve the current build.
  // A page route cannot intercept the browser's service worker update check.
  const worker = readFileSync('sw.js', 'utf8').replace(/const VERSION = '[^']+';/, "const VERSION = 'plg-previous';");
  const english = JSON.parse(readFileSync('data/i18n/en.json', 'utf8'));
  let previous = true;
  const { base, goOffline } = await offlineHarness(browserName, context, [(req, res) => {
    if (previous && req.url === '/sw.js') {
      res.setHeader('Content-Type', 'text/javascript');
      return res.end(worker);
    }
    if (previous && req.url === '/data/i18n/en.json') {
      res.setHeader('Content-Type', 'application/json');
      return res.end(JSON.stringify({ ...english, 'gallery.helpTitle': 'Previous shell' }));
    }
    res.emit('next');
  }]);
  await page.goto(base + '/favicon.svg');
  await page.evaluate(async () => { await navigator.serviceWorker.register('/sw.js'); });
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.goto(base + '/');
  await expect(page.locator('.card').first()).toBeVisible();
  await expect(page.locator('#tool-help summary')).toHaveText('Previous shell');

  // **Japanese, not Mandarin, and the pair matters now.** A conversation board's
  // corpus is precached in the shell, so saving `zh-Hans__en` leaves only its fonts
  // for the pack cache and this test would be asserting about an empty half of the
  // system. `ja__en` is an ordinary pair, which is the case this is named for.
  const saved = await save(page, 'ja', 'en');
  expect(saved.ok, `did not cache: ${JSON.stringify(saved.failed)}`).toBe(true);

  // Named URLs really are in the pack cache, not merely reported as cached.
  const cached = await page.evaluate(async () => {
    const cache = await caches.open('plg-packs');
    return (await cache.keys()).map((r) => new URL(r.url).pathname);
  });
  expect(cached).toContain('/data/lang/ja/social.csv');
  expect(cached.some((u) => u.endsWith('.woff2'))).toBe(true);

  // The pack cache is not version-scoped, because `VERSION` is a content hash of
  // the *shell*: a one-character CSS change used to discard every pack every reader
  // had saved, which is the one thing saving exists to prevent.
  previous = false;
  await page.evaluate(async () => { await (await navigator.serviceWorker.ready).update(); });
  await expect(page.locator('#tool-help summary')).toHaveText(english['gallery.helpTitle']);
  const names = await page.evaluate(() => caches.keys());
  expect(names).not.toContain('plg-previous-shell');
  expect(names).toContain('plg-packs');
  expect(names.some((n) => n.startsWith('plg-') && n.endsWith('-shell'))).toBe(true);

  // And it still works with the network off, which is the point. The pair that was
  // saved, not another one: a sheet needs its subset fonts and those are exactly
  // what a save is for, so asking for a pair nobody saved would test the opposite.
  await goOffline();
  await page.goto(base + '/customize.html?target=ja&source=en');
  await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });
});

test('a shell file is never shadowed by a copy in the pack cache', async ({ page }) => {
  test.skip(!HAS_PACKS, NEEDS_PACKS);
  // The shell is version-scoped and the pack cache is not, deliberately -- so a
  // file in both is a file a deploy cannot replace. `caches.match` searches caches
  // in creation order and the pack cache outlives the shell, so the stale copy is
  // the one that answers.
  //
  // The fetch handler used to decide by path, sending every `/data/` request to the
  // pack cache, and two thirds of the shell manifest is under `data/`: the whole
  // registry, every respell table, every interface catalogue. That is how a Windows
  // reader came to hold a `languages.csv` naming a script their `scripts.csv` did
  // not have yet, and the studio died with `Cannot read properties of undefined
  // (reading 'font_stack')`.
  await page.goto('/');
  await expect(page.locator('.card').first()).toBeVisible();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  // The studio asks for far more of the registry than the gallery does, and a save
  // is what fills the pack cache with the files that legitimately belong there.
  await page.goto('/customize.html?target=zh-Hans&source=en');
  await expect(page.locator('.face.focused')).toBeVisible({ timeout: 90_000 });
  await save(page, 'zh-Hans', 'en');
  // Revalidation is fire-and-forget, so give the writes a moment to land rather
  // than polling until the answer is the one we want -- which would hide the bug.
  await page.waitForTimeout(1500);

  const { overlap, packOnly } = await page.evaluate(async () => {
    const names = await caches.keys();
    const shell = await caches.open(names.find((n) => n.endsWith('-shell')) ?? '');
    const pack = await caches.open('plg-packs');
    const inShell = new Set((await shell.keys()).map((r) => r.url));
    const inPack = (await pack.keys()).map((r) => r.url);
    return {
      overlap: inPack.filter((u) => inShell.has(u)).map((u) => new URL(u).pathname),
      packOnly: inPack.filter((u) => !inShell.has(u)).length,
    };
  });
  expect(overlap).toEqual([]);
  // And the pack cache is still doing its job, so this is not passing by being
  // empty. `zh-Hans__en` is deliberately the pair used here, because it is a
  // conversation board's pair and therefore has the *largest* overlap with the
  // shell -- its whole corpus is precached, which is what makes it the sharpest
  // test of the skip. What is left for the pack cache is the pair's subset fonts,
  // so that is what is asserted rather than a count that moves whenever a board
  // declares another pair.
  expect(packOnly).toBeGreaterThan(10);
  const fonts = await page.evaluate(async () => {
    const pack = await caches.open('plg-packs');
    return (await pack.keys()).map((r) => new URL(r.url).pathname)
      .filter((p) => p.endsWith('.woff2') || p.endsWith('.ttf')).length;
  });
  expect(fonts, 'the pair\'s subset fonts belong in the pack cache').toBeGreaterThan(10);
});

test('a shell file is never refreshed in place from the network', async ({ page, context, browserName }) => {
  test.skip(!HAS_PACKS, NEEDS_PACKS);
  // Only Chromium routes a service worker's own fetches through `context.route`.
  test.skip(browserName !== 'chromium', 'needs a service worker\'s requests routed');
  // The shell's files agree because they were installed together. Revalidating them
  // into the running worker's cache mixed two deploys whenever the next install could
  // not complete -- a blocker refusing one file was enough -- and the studio died on
  // a button last week's page did not have.
  await page.goto('/');
  await expect(page.locator('.card').first()).toBeVisible();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const before = await page.evaluate(async () => {
    const shell = await caches.open((await caches.keys()).find((n) => n.endsWith('-shell')) ?? '');
    return (await shell.match('style.css'))?.text();
  });
  expect(before).toBeTruthy();

  await context.route('**/style.css', (route) => route.fulfill({ body: '/* another deploy */', contentType: 'text/css' }));
  await page.reload();
  await expect(page.locator('.card').first()).toBeVisible();
  await page.waitForTimeout(1500);
  const after = await page.evaluate(async () => {
    const shell = await caches.open((await caches.keys()).find((n) => n.endsWith('-shell')) ?? '');
    return (await shell.match('style.css'))?.text();
  });
  expect(after).toBe(before);
});

test('a page whose module a blocker refuses says so rather than staying blank', async ({ page }) => {
  // A module graph that cannot be fetched runs nothing, so no module can report it;
  // the page's own first script does. This is the blank board a reader got when
  // EasyPrivacy refused `ui/platform/beacon.js`.
  await page.route('**/ui/platform/flasher.js', (route) => route.abort('blockedbyclient'));
  await page.goto('/conversation.html?target=zh-Hans&source=en');
  await expect(page.locator('.load-failed')).toContainText('did not finish loading');
});

test('a first visit does not reload itself when the worker takes charge', async ({ page }) => {
  test.skip(!HAS_PACKS, NEEDS_PACKS);
  // `controllerchange` is how a deploy reaches a page that is already open: the new
  // worker claims it, and the page reloads so the reader sees the new shell rather
  // than the one their tab was parsed from. The hazard is the other case, which
  // fires the same event -- the *first* worker taking charge of a page that had
  // none. Reloading there would reload every first visit, and a reload that
  // re-registers could do it again.
  await page.goto('/');
  await expect(page.locator('.card').first()).toBeVisible();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  // A value that cannot survive a navigation.
  await page.evaluate(() => { /** @type {any} */ (window).__plgSentinel = 'kept'; });
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => /** @type {any} */ (window).__plgSentinel)).toBe('kept');
  // And the page is still usable rather than mid-reload.
  await expect(page.locator('.card').first()).toBeVisible();
});

// --- conversation boards (C5) -----------------------------------------------

test('a stale page in the pack cache is never served under current modules', async ({ page }) => {
  // Reported as `Cannot read properties of null (reading 'replaceChildren')` on the
  // studio, on some language pairs and not others, with the tree's checkboxes drawn
  // and its labels blank. That is `createSectionPicker` finding no `#section-picker`
  // -- an element added on 2026-09-15 -- because the page it was running in predated
  // it. `caches.match` searches every cache, the pack cache outlives a deploy, and an
  // older worker had keyed pages by their full URL: so the pairs first opened before
  // that date each carried a page of their own, and got it back under this week's
  // modules. The fix is a rule, not a guard: a navigation is answered from the
  // version-scoped shell alone, where the page and its modules agree by construction.
  test.skip(!HAS_PACKS, NEEDS_PACKS);
  await page.goto('/');
  await expect(page.locator('.card').first()).toBeVisible();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

  // An old page, keyed by full URL, sitting where a deploy cannot reach it.
  await page.evaluate(async () => {
    const stale = '<!doctype html><html><body><h1>old page</h1></body></html>';
    const cache = await caches.open('plg-packs');
    await cache.put(new Request('/customize.html?target=zh-Hans&source=en'),
      new Response(stale, { headers: { 'content-type': 'text/html' } }));
  });

  await page.goto('/customize.html?target=zh-Hans&source=en');
  // The current page, with the element the current modules need in it.
  await expect(page.locator('#section-picker')).toHaveCount(1);
  await expect(page.locator('h1', { hasText: 'old page' })).toHaveCount(0);
  await expect(page.locator('body > .container')).toHaveCount(0);
});

test('a board works on a cold offline visit with nothing saved @smoke', async ({ page, context, browserName }) => {
  // **O01, and the reason a board's corpus is in the shell.** Everything else in
  // this app is something a reader chose in advance -- they browsed the gallery,
  // opened a sheet, and if they meant to use it abroad they saved the pair. Someone
  // face down on a massage table in a country whose language they do not speak did
  // none of that and has no signal to do it now.
  //
  // Measured before it was fixed: offline without the pair saved, the board came up
  // with zero buttons and `LoadError: data/concepts/social.csv: HTTP 504`, because
  // `loadCorpus` reads every concept group and `loadLanguage` asks every group of
  // each language. Deliberately *no* `save()` call here -- adding one would make
  // this pass for the wrong reason and stop testing the thing it is named for.
  test.skip(!HAS_PACKS, NEEDS_PACKS);
  const { base, goOffline } = await offlineHarness(browserName, context);
  await page.goto(`${base}/`);
  await expect(page.locator('.card').first()).toBeVisible();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

  /** @type {string[]} */ const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 140)));
  await goOffline();
  await page.goto(`${base}/conversation.html?target=zh-Hans&source=en&board=spa&replies=1`);

  await expect(page.locator('.board-cell').first()).toBeVisible({ timeout: 30_000 });
  // The whole grid, not merely a page that rendered: a board that resolves half its
  // phrases draws the rest disabled, which is a different failure wearing the same
  // face.
  // Twelve since the board audit put the price and duration questions on the grid.
  await expect(page.locator('.board-cell')).toHaveCount(12);
  await expect(page.locator('.board-cell-off')).toHaveCount(0);
  await expect(page.locator('#board-status')).toBeEmpty();

  // A message, a submenu and a reply, all with the network off -- the three things
  // that each read from a different part of the corpus.
  await page.locator('[data-button="stop"]').click();
  await expect(page.locator('.board-message-text')).toHaveText(/\p{Script=Han}/u);
  await page.locator('.board-message').click({ position: { x: 12, y: 12 } });

  await page.locator('[data-button="focus"]').click();
  await expect(page.locator('[data-button="shoulders"]')).toBeVisible();
  await page.locator('#board-up').click();

  await page.locator('[data-button="avoid"]').click();
  await page.locator('.board-reply').click();
  await expect(page.locator('.board-answer')).toHaveCount(6);
  await page.locator('.board-back').click();
  await page.locator('.board-message').click({ position: { x: 12, y: 12 } });

  // A duration reply, which reads from three different concept groups and from
  // CLDR -- none of which may need the network either. On the Time board, because
  // that is where the wait question lives now; navigating to a *second* board with
  // the network off is the better test anyway, since the shell has to carry every
  // board a pair declares and not only the one someone happened to open first.
  await page.goto(`${base}/conversation.html?target=zh-Hans&source=en&board=time`);
  await expect(page.locator('.board-cell').first()).toBeVisible({ timeout: 30_000 });
  await page.locator('[data-button="wait"]').click();
  await page.locator('.board-reply').click();
  await expect(page.locator('.board-answer').first()).toHaveText(/\p{Script=Han}/u);
  await page.locator('.board-answer-entry').click();
  await page.locator('.board-entry-amount').fill('25');
  await expect(page.locator('.board-entry-preview')).toHaveText('25分钟');

  expect(errors).toEqual([]);
});

test('a shell update does not pull a message out from under a conversation', async ({ page, context }) => {
  // O04. `registerOffline` reloads the page when a new worker takes charge, which is
  // what makes a deploy land on the first visit rather than the second -- and a
  // reload while somebody is holding the phone out to a stranger would take the
  // sentence off the screen mid-sentence. The guard is that the reload only fires
  // where a controller was *already* present and the page has not navigated since.
  test.skip(!HAS_PACKS, NEEDS_PACKS);
  await page.goto('/conversation.html?target=zh-Hans&source=en&board=spa');
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);

  await page.locator('[data-button="stop"]').click();
  const shown = await page.locator('.board-message-text').textContent();

  // Offline, so no update can arrive; the message must still be there after the
  // worker has had every chance to do something about it.
  await context.setOffline(true);
  await page.waitForTimeout(2500);
  await expect(page.locator('.board-message-text')).toHaveText(shown ?? '');
});

test('a board opened with a connection opens again without one', async ({ page, context }) => {
  // **Reported as "converse does not work for most languages".** The shell carries
  // the concept bank and the default pair's rows and no more, which is right -- fifty
  // languages of rows is some seven megabytes -- but it meant that with the network
  // off, converse worked in Mandarin and nowhere else, because Mandarin is the pair
  // the shell ships with. Opening a board is the moment there demonstrably *is* a
  // connection, so that is when the pair it is using gets kept.
  /** @type {string[]} */ let reads = [];
  page.on('request', (r) => { if (r.url().includes('/data/lang/de/')) reads.push(r.url()); });
  await page.goto('/conversation.html?target=de&source=en&board=emergency');
  await expect(page.locator('.board-cell').first()).toBeVisible();
  // The worker has to be in charge before the network goes, or the offline visit is
  // testing the browser's cache rather than this app's.
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const labels = await page.locator('.board-cell').allTextContents();
  // The worker answers when it has finished, and the page does not wait on it.
  await expect.poll(async () => page.evaluate(async () => {
    const cache = await caches.open('plg-packs');
    return (await cache.keys()).filter((r) => r.url.includes('/data/lang/de/')).length;
  }), { timeout: 30_000 }).toBeGreaterThan(0);

  /** @type {string[]} */ const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 160)));
  await context.setOffline(true);
  try {
    await page.goto('/conversation.html?target=de&source=en&board=emergency');
    await expect(page.locator('.board-cell').first()).toBeVisible({ timeout: 30_000 });
    // The whole grid, in the same order, with nothing drawn unavailable: a board that
    // resolves half its phrases is a different failure wearing the same face.
    expect(await page.locator('.board-cell').allTextContents()).toEqual(labels);
    await expect(page.locator('.board-cell[disabled]')).toHaveCount(0);
    // German declares an axis about who is speaking, so the board reads its
    // `variants.csv` too -- leaving that out of the list cost exactly this visit,
    // with `LoadError: data/lang/de/variants.csv: HTTP 504`.
    expect(errors).toEqual([]);
  } finally {
    await context.setOffline(false);
  }

  // **Asked for once, not on every open.** `cache.add` always fetches, which is what
  // the Save button wants -- a pack saved before a data change gets the new rows by
  // being asked for again. A board warms its own pair on every open, and re-fetching
  // sixty files each time would spend a connection the reader may be paying for on
  // rows already in hand. Counted against the cold open, where the page's own reads
  // and the worker's are both in the total.
  const cold = reads.length;
  reads = [];
  await page.goto('/conversation.html?target=de&source=en&board=intro');
  await expect(page.locator('.board-cell').first()).toBeVisible();
  await page.waitForTimeout(2500);
  // The page reads every group of both languages whatever the board is, so the only
  // thing that can differ between the two opens is what the worker went back for.
  expect(reads.length).toBeLessThan(cold);
});
