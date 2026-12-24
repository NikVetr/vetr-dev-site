import { expect, test } from '@playwright/test';
import { models } from '../sum-to-zero/compute.js';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('vetr:tutorials', 'off'));
});

test('follow the gallery, change the example, search the papers and return', async ({ page }) => {
  await page.goto('./');
  await page.locator('[data-mosaic-key="sum-to-zero"]').click();
  await expect(page.locator('#question')).toContainText('every score');
  const slider = page.locator('#param-shift-range');
  const input = page.locator('#param-shift-number');
  await slider.press('Home');
  await expect(input).toHaveValue('-12');
  await expect(page.locator('#caption')).toContainText('85.0');
  await input.fill('22');
  await expect(input).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#issues')).toBeVisible();
  await input.fill('0');
  await expect(page.locator('#issues')).toBeHidden();
  await expect(slider).toHaveValue('0');
  await page.locator('#reset').click();
  await expect(input).toHaveValue('7');
  await page.locator('#history-undo').click();
  await expect(input).toHaveValue('0');
  await page.locator('#zoom').press('Enter');
  await expect(page.getByRole('dialog').getByRole('img')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('#open-guide').click();
  await expect(page.locator('#contents a')).toHaveCount(36);
  await page.locator('#search').fill('Note 2.7');
  await expect(page.locator('#contents a')).toHaveAttribute('href', '#agreement');
  await page.locator('#search').fill('Appendix F');
  await expect(page.locator('#contents a')).toHaveCount(4);
  await page.locator('#search').fill('F.2');
  await page.locator('#contents [href="#scales"]').click();
  await expect(page.locator('#guide')).toBeHidden();
  await expect(page.locator('#question')).toBeFocused();
  await expect(page.locator('#chapters [aria-current]')).toHaveAttribute('href', '#scales');
  await page.goBack();
  await expect(input).toHaveValue('0');
  await page.locator('#adjacent [rel="next"]').click();
  await expect(page).toHaveURL(/#ridge$/);
  await expect(page.locator('#answer')).not.toHaveAttribute('open', '');
  await page.locator('#answer summary').click();
  await expect(page.locator('#answer p')).toBeVisible();
});

test('the core route keeps the experiment, skips reference chapters and supports Back', async ({ page }) => {
  await page.goto('sum-to-zero/#sweep');
  await page.locator('#param-shift-number').fill('3');
  await page.locator('#arrows .route').click();
  await expect(page).toHaveURL(/#core\/sweep$/);
  await expect(page.locator('#param-shift-number')).toHaveValue('3');
  await expect(page.locator('#chapters a')).toHaveCount(15);
  await expect(page.locator('#reasoning')).toContainText('predict a sixth school');
  await expect(page.locator('#reasoning a').first()).toHaveAttribute('href', '#core/recover');
  const next = page.locator('#adjacent [rel=next]');
  for (const id of ['ridge', 'contrasts', 'recover', 'school-fit']) {
    await next.click();
    await expect(page.locator('#chapters [aria-current]')).toHaveAttribute('href', '#core/' + id);
  }
  await page.getByText('Draws', { exact: true }).click();
  await expect(page.locator('#caption')).toContainText('2,000');
  await page.getByText('Read the model and run it with CmdStan').click();
  await expect(page.locator('#reasoning pre').first()).toContainText('sum_to_zero_vector');
  await next.click();
  await expect(page).toHaveURL(/#core\/margins$/);
  await page.locator('#arrows .route').click();
  await expect(page.locator('#chapters a')).toHaveCount(36);
  await page.goBack();
  await expect(page.locator('#counter')).toContainText('Core route');
  await page.goBack();
  await expect(page.locator('#caption')).toContainText('2,000');
  await page.goto('sum-to-zero/#core/laboratory');
  await expect(page.locator('#counter')).toContainText('15 / 15');
  await expect(page.locator('#adjacent a').last()).toHaveAttribute('href', '#prism');
});

test('an extra lesson has both readings and returns to the core route with the same experiment', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto('sum-to-zero/#core/scales');
  await expect(page.locator('.versions [aria-current]')).toContainText('Streamlined');
  await expect(page.locator('#counter')).toContainText('Extra');
  await expect(page.locator('#adjacent [rel=next]')).toHaveAttribute('href', '#core/margins');
  await expect(page.locator('#chapters [aria-current]')).toHaveAttribute('href', '#core/scales');
  const precision = page.locator('#param-precision-number');
  await precision.fill('6');
  const diagram = page.locator('#diagram .sum-diagram');
  const chart = await diagram.innerHTML();
  await page.locator('#answer summary').click();
  const short = await page.locator('#reasoning').innerText();
  await page.locator('#reasoning .more').press('Enter');
  await expect(page).toHaveURL(/#scales$/);
  await expect(page.locator('#reasoning')).toBeFocused();
  await expect(page.locator('#reasoning details').first()).toBeVisible();
  expect((await page.locator('#reasoning').innerText()).length).toBeGreaterThan(short.length);
  await expect(precision).toHaveValue('6');
  await expect(page.locator('#answer')).toHaveAttribute('open', '');
  expect(await diagram.innerHTML()).toEqual(chart);
  await page.locator('#arrows .route').click();
  await expect(page.locator('#reasoning')).toHaveText(short, { useInnerText: true });
  await page.locator('#open-guide').click();
  await page.locator('#search').fill('Note 2.7');
  await page.locator('#contents [href="#core/agreement"]').click();
  await expect(page.locator('#counter')).toContainText('Extra');
  await page.locator('#adjacent [rel=next]').click();
  await expect(page).toHaveURL(/#core\/benchmarks$/);
  await expect(page.locator('#counter')).toContainText('12 / 15');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
});

test('the tour follows the experiment and keeps its question readable on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('sum-to-zero/?tutorial');
  const next = page.locator('[data-tour=next]');
  await next.click();
  await expect(next).toBeDisabled();
  await expect(page.locator('[data-tour-target] #param-shift-number')).toBeVisible();
  await page.locator('#param-shift-number').fill('0');
  await expect(next).toBeDisabled();
  await page.locator('[data-tour-target] #param-pupils-number').fill('80');
  await expect(next).toBeEnabled();
  await page.locator('#param-pupils-number').fill('101');
  await expect(next).toBeDisabled();
  await page.locator('#param-pupils-number').fill('80');
  await next.click();
  await expect(next).toBeDisabled();
  await page.locator('#challenge').click({ trial: true });
  await page.locator('#answer summary').click();
  await expect(next).toBeEnabled();
  await page.locator('#challenge').click({ trial: true });
  await page.locator('#answer p').click({ trial: true });
  await page.locator('#answer summary').click();
  await expect(next).toBeDisabled();
});

test('every lesson renders equations, examples and answers on small screens', async ({ page }) => {
  /** @type {string[]} */
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width: 375, height: 812 });
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('sum-to-zero/#tensor');
  await expect(page.locator('#question')).toContainText('60 population');
  for (const lesson of Object.keys(models)) {
    const result = await page.evaluate(id => {
      const app = /** @type {any} */ (window).Intuitions;
      const out = app.submit({ entry: 'sum-to-zero', params: { lesson: id } });
      document.querySelectorAll('#reasoning details, #answer').forEach(d => d.setAttribute('open', ''));
      const diagram = document.querySelector('#diagram .sum-diagram');
      return {
        shown: app.getRequest().params.lesson,
        same: JSON.stringify(out) === JSON.stringify(app.getResult()),
        math: document.querySelectorAll('#reasoning math').length,
        spill: document.documentElement.scrollWidth - innerWidth,
        caption: document.querySelector('#caption')?.textContent?.trim().length,
        width: diagram?.getBoundingClientRect().width,
        remaining: document.querySelector('#reasoning')?.textContent?.includes('$'),
      };
    }, lesson);
    expect(result.shown).toBe(lesson);
    expect(result.same).toBe(true);
    expect(result.spill, lesson).toBe(0);
    expect(result.remaining, lesson).toBe(false);
    expect(result.math, lesson).toBeGreaterThan(0);
    expect(result.caption, lesson).toBeGreaterThan(10);
    expect(result.width, lesson).toBeGreaterThan(300);
    const control = page.locator('#controls input[type=range], #controls select, #controls input[type=radio]:checked').first();
    const original = await page.locator('#diagram .sum-diagram').innerHTML();
    // Home and End do not select an option in a closed macOS menu.
    const selected = await control.evaluate(el => el instanceof HTMLSelectElement ? el.selectedIndex : null);
    if (selected !== null) {
      await control.selectOption({ index: selected === 0 ? 1 : 0 });
    } else if (await control.getAttribute('type') === 'radio') {
      await control.press('ArrowRight');
    } else {
      const atMax = await control.evaluate(el => el instanceof HTMLInputElement && el.value === el.max);
      await control.press(atMax ? 'Home' : 'End');
    }
    expect(await page.locator('#diagram .sum-diagram').innerHTML(), lesson).not.toEqual(original);
  }
  expect(errors).toEqual([]);
});
