// Reading the studio's item counter, without pinning the corpus size.
//
// These specs used to assert literals like "358 of 413". The corpus is meant to
// grow -- it went from 413 to 755 concepts in one change -- and every one of those
// assertions failed at once, all of them for the same uninteresting reason. What
// the tests actually care about is the direction a count moves when you toggle
// something, so that is what they assert now.

import { expect } from '@playwright/test';

/**
 * The counter, once it has settled on a value. Returns included and total.
 * @param {import('@playwright/test').Page} page
 * @returns {Promise<{included:number, total:number}>}
 */
export async function counts(page) {
  const locator = page.locator('#counts');
  await expect(locator).toHaveText(/\d+ of \d+ items/, { timeout: 90_000 });
  const text = (await locator.textContent()) ?? '';
  const m = /(\d+) of (\d+) items/.exec(text);
  if (!m) throw new Error(`unreadable item count: ${JSON.stringify(text)}`);
  return { included: Number(m[1]), total: Number(m[2]) };
}

/**
 * Wait for the counter to reach a specific number of included items. Use when a
 * change has a known size -- adding one term adds exactly one item.
 * @param {import('@playwright/test').Page} page @param {number} included
 */
export async function expectIncluded(page, included) {
  await expect(page.locator('#counts')).toHaveText(
    new RegExp(`^${included} of \\d+ items$`), { timeout: 90_000 },
  );
}

/**
 * Wait for the counter to move off a value, then return the new one. A solve is
 * debounced and takes a moment, so "it changed" needs polling rather than a read.
 * @param {import('@playwright/test').Page} page @param {number} from
 */
export async function expectIncludedNot(page, from) {
  await expect(page.locator('#counts')).not.toHaveText(
    new RegExp(`^${from} of \\d+ items$`), { timeout: 90_000 },
  );
  return counts(page);
}

/**
 * The counter once it has stopped moving, rather than merely moved.
 *
 * `expectIncludedNot` returns the first value that differs from the one given, which
 * is the right answer for a single toggle and the wrong one for a burst: a spec that
 * clicked two hundred checkboxes read an intermediate count, and then compared a
 * later reading against it and found the sheet had *shrunk*. Two equal readings a
 * beat apart, with no solve running at either (`#status[data-busy]`), mean the
 * debounced re-solve has caught up. The busy check matters since the solve moved to a
 * worker: under load it outlasts the beat, and two readings of the old count were
 * taken as settled while it ran.
 * @param {import('@playwright/test').Page} page
 * @returns {Promise<{included:number, total:number}>}
 */
export async function settledCounts(page) {
  let last = -1;
  await expect.poll(async () => {
    const { included } = await counts(page);
    const idle = await page.locator('#status').getAttribute('data-busy') !== '1';
    const stable = idle && included === last;
    last = idle ? included : -1;
    return stable;
  }, { timeout: 120_000, intervals: [700, 700, 700, 1500] }).toBe(true);
  return counts(page);
}

/**
 * The face count the studio settled on, read from its own status line. Tests used
 * to hardcode 4, which was true only while the corpus was 413 concepts; auto faces
 * follow the content by design, so the number is not the invariant -- the agreement
 * between the status line, the face strip and the plan is.
 * @param {import('@playwright/test').Page} page
 * @returns {Promise<number>}
 */
export async function faceCount(page) {
  const status = page.locator('#status');
  await expect(status).toHaveText(/Faces: \d+/, { timeout: 120_000 });
  const text = (await status.textContent()) ?? '';
  const m = /Faces: (\d+)/.exec(text);
  if (!m) throw new Error(`unreadable status: ${JSON.stringify(text)}`);
  const faces = Number(m[1]);
  expect(faces % 2).toBe(0);
  return faces;
}
