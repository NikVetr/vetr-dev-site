import { expect, test } from '@playwright/test';

const replay = (/** @type {import('@playwright/test').Page} */ page) => page.evaluate(() => /** @type {any} */ (window).Seating.replay());

/**
 * Plays from the first seating on a stopped clock, after the given clicks of Play/Pause,
 * and returns the move on view once `ms` of clock time have run.
 * @param {import('@playwright/test').Page} page @param {number} clicks @param {number} ms
 */
async function playFor(page, clicks, ms) {
  await page.clock.install();
  await page.goto('./');
  await expect(page.locator('html')).toHaveAttribute('data-ready', 'true');
  await page.locator('#speed').fill('0'); // half a move a second, 1.2 s a swap
  await page.getByRole('button', { name: 'Start' }).click();
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  for (let i = 0; i < clicks; i++) await page.locator('#play').click();
  await page.clock.runFor(ms);
  return replay(page);
}

test('Pause then Play leaves one replay loop, at the pace of a single Play', async ({ page, browser }) => {
  const once = await playFor(page, 1, 9000);
  expect(once).toMatchObject({ playing: true });
  const other = await browser.newPage();
  const resumed = await playFor(other, 3, 9000); // Play, Pause, Play before the first move lands
  expect(resumed).toEqual(once);
  await other.close();
});
