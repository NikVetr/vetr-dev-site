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
  await expect(page.locator('#contents a')).toHaveCount(32);
  await page.locator('#search').fill('Note 2.7');
  await expect(page.locator('#contents a')).toHaveAttribute('href', '#agreement');
  await page.locator('#search').fill('Appendix F');
  await expect(page.locator('#contents a')).toHaveCount(3);
  await page.locator('#search').fill('F.2');
  await page.locator('#contents [href="#scales"]').click();
  await expect(page.locator('#guide')).toBeHidden();
  await expect(page.locator('#question')).toBeFocused();
  await expect(page.locator('#chapters [aria-current]')).toHaveAttribute('href', '#scales');
  await page.goBack();
  await expect(input).toHaveValue('0');
  await page.locator('#adjacent [rel="next"]').click();
  await expect(page).toHaveURL(/#contrasts$/);
  await expect(page.locator('#answer')).not.toHaveAttribute('open', '');
  await page.locator('#answer summary').click();
  await expect(page.locator('#answer p')).toBeVisible();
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
    const end = await control.evaluate(el => el instanceof HTMLInputElement && el.type === 'radio'
      ? el === el.closest('fieldset')?.querySelector('input')
      : el instanceof HTMLSelectElement ? el.selectedIndex < el.options.length - 1
      : el instanceof HTMLInputElement && el.value !== el.max);
    const toggle = await control.getAttribute('type') === 'radio';
    await control.press(toggle ? 'ArrowRight' : end ? 'End' : 'Home');
    expect(await page.locator('#diagram .sum-diagram').innerHTML(), lesson).not.toEqual(original);
  }
  expect(errors).toEqual([]);
});
