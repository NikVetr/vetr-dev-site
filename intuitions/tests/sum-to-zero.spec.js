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
  await expect(page.locator('#history-undo')).toBeDisabled();
  await expect(page.locator('#history-redo')).toBeDisabled();
  await page.goBack();
  await expect(input).toHaveValue('0');
  await page.locator('#adjacent [rel="next"]').click();
  await expect(page).toHaveURL(/#ridge$/);
  await expect(page.locator('#answer')).not.toHaveAttribute('open', '');
  await page.locator('#answer summary').click();
  await expect(page.locator('#answer p')).toBeVisible();
});

test('topic search recognizes statistical notation without incidental substrings', async ({ page }) => {
  await page.goto('sum-to-zero/#sweep');
  await page.locator('#open-guide').click();
  const hits = async (/** @type {string} */ query) => {
    await page.locator('#search').fill(query);
    return page.locator('#contents a').evaluateAll(links => links.map(a => a.getAttribute('href')));
  };
  expect(await hits('ESS')).toContain('#retries');
  expect(await hits('ESS')).not.toContain('#sweep');
  expect(await hits('Stan')).toContain('#school-fit');
  expect(await hits('Stan')).not.toContain('#scales');
  expect(await hits('τ')).toContain('#recover');
  expect(await hits('τ')).toEqual(await hits('tau'));
  expect(await hits('R-hat')).toContain('#retries');
  expect(await hits('R̂')).toEqual(await hits('R-hat'));
  expect(await hits('noncentered')).toContain('#centering');
  expect(await hits('noncentered')).toEqual(await hits('non-centered'));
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
  await page.locator('#param-view').selectOption('draws');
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

test('dragging a reversed axis updates the sum and creates one undo step', async ({ page }) => {
  await page.goto('sum-to-zero/#sweep');
  const marker = page.locator('#diagram [data-drag=shift]').last();
  await marker.scrollIntoViewIfNeeded();
  const { x, y, distance } = await marker.evaluate(handle => {
    const box = handle.getBoundingClientRect();
    return { x: box.left + box.width / 2, y: box.top + box.height / 2,
      distance: handle.closest('svg').getBoundingClientRect().width * 39 / 480 };
  });
  await page.mouse.move(x, y);
  await page.mouse.down();
  const announcements = page.locator('#caption + [role=status]');
  const before = await announcements.textContent();
  await page.mouse.move(x + distance, y, { steps: 6 });
  await expect(announcements).toHaveText(before || '');
  await page.mouse.up();
  await expect(announcements).toHaveText(await page.locator('#caption').innerText());
  await expect(page.locator('#larger')).toBeHidden();
  await expect(page.locator('#param-shift-number')).toHaveValue('2');
  await expect(page.locator('#sum dd')).toHaveText(['71.0', '+ 2.0', '= 73.0']);
  await page.locator('#history-undo').click();
  await expect(page.locator('#param-shift-number')).toHaveValue('7');
  await page.locator('#zoom').click();
  await page.locator('#enlarged [data-value="0"]').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#param-shift-number')).toHaveValue('0');
  await page.locator('#history-undo').click();
  await expect(page.locator('#param-shift-number')).toHaveValue('7');
});

test('a comparison keeps edits private until a valid case is applied', async ({ page }) => {
  await page.goto('sum-to-zero/#core/sweep');
  await page.locator('#scenes button').last().click();
  await page.locator('#compare').click();
  const side = page.locator('#cases section').last();
  const select = side.locator('.case-name select');
  await expect(select).toHaveValue('2');
  await select.selectOption('1');
  await side.locator('summary').click();
  const shift = side.locator('#case-B-shift-number');
  await shift.fill('20');
  await expect(side.locator('.case-issue')).toBeVisible();
  await expect(side.locator('.apply')).toBeDisabled();
  await shift.fill('5');
  await expect(select).toHaveValue('-1');
  await expect(page.locator('#cases section').first().locator('.case-name select')).toHaveValue('0');
  await expect(page.locator('#param-shift-number')).toHaveValue('0');
  await side.locator('.apply').click();
  await expect(page.locator('#param-shift-number')).toHaveValue('5');
  await expect(page.locator('#param-pupils-number')).toHaveValue('10');
  await page.locator('#history-undo').click();
  await expect(page.locator('#param-pupils-number')).toHaveValue('100');
  await expect(page.locator('#param-shift-number')).toHaveValue('0');
});

test.describe('touch interactions', () => {
  test.use({ hasTouch: true, viewport: { width: 375, height: 812 } });
  test('a continuous touch drag reaches the requested tick on a log axis', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'Sending a sequence of touch points requires the Chromium protocol.');
    await page.goto('sum-to-zero/#core/conditioning');
    const handle = page.locator('#diagram [data-drag=replicates]');
    await handle.evaluate(el => el.scrollIntoView({ block: 'center' }));
    const { x, y, target } = await handle.evaluate(el => {
      const box = el.getBoundingClientRect();
      const svg = el.closest('svg').getBoundingClientRect();
      const width = svg.width * 379 / 480;
      return { x: box.left + box.width / 2, y: box.top + box.height / 2,
        target: svg.left + svg.width * 78 / 480 + width * Math.log(10) / Math.log(500) };
    });
    const client = await page.context().newCDPSession(page);
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let i = 1; i <= 5; i++) {
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (target - x) * i / 5, y }] });
    }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.locator('#param-replicates-number')).toHaveValue('10');
    await page.locator('#history-undo').tap();
    await expect(page.locator('#param-replicates-number')).toHaveValue('192');
  });

  test('compare cases at the same location without losing edits', async ({ page }) => {
    await page.goto('sum-to-zero/#sweep');
    await page.locator('#compare').tap();
    const figure = page.locator('.case-chart:visible');
    const top = await figure.evaluate(el => el.getBoundingClientRect().top);
    await figure.locator('[data-value="0"]').tap();
    await page.locator('#switch-case button').last().tap();
    await expect(page.locator('#cases section').last()).toBeVisible();
    expect(await figure.evaluate(el => el.getBoundingClientRect().top)).toBeCloseTo(top, 0);
    await page.locator('#switch-case button').first().tap();
    await expect(page.locator('#case-A-shift-number')).toHaveValue('0');
    await page.keyboard.press('Escape');
    await expect(page.locator('#param-shift-number')).toHaveValue('7');
  });

  test('tap a score, get a hint and keep the solved question in both readings', async ({ page }) => {
    await page.goto('sum-to-zero/#sweep');
    await page.locator('#diagram [data-value="0"]').tap();
    await expect(page.locator('#param-shift-number')).toHaveValue('0');
    await page.locator('#choices button').first().tap();
    await expect(page.locator('#feedback')).toContainText('one vote');
    await expect(page.locator('#answer p')).toBeHidden();
    await page.locator('#choices button').nth(1).tap();
    await expect(page.locator('#answer p')).toBeVisible();
    await page.locator('#arrows .route').tap();
    await expect(page.locator('#chapters [href="#core/sweep"] .completed')).toHaveCount(1);
    await page.locator('#open-guide').tap();
    await expect(page.locator('#contents [href="#core/sweep"] .completed')).toBeVisible();
  });
});

test('compare a new school, its pupil and a model that estimates the school SD', async ({ page }) => {
  await page.goto('sum-to-zero/#core/school-fit');
  const scene = name => page.locator('#scenes').getByRole('button', { name, exact: true });
  await scene('New school').click();
  await expect(page.locator('#caption')).toContainText('72.07 with SD 6.40');
  await page.locator('#diagram [data-value="pupil"]').click();
  await expect(page.locator('#param-view')).toHaveValue('pupil');
  await expect(page.locator('#caption')).toContainText('one pupil at a new school');
  await scene('Check SD').click();
  await expect(page.locator('#caption')).toContainText('4.39%');
  await page.locator('#diagram [data-value="10"]').click();
  await expect(page.locator('#param-tau-number')).toHaveValue('10');
  await expect(page.locator('#caption')).toContainText('47.7 to 94.2');
  await page.locator('#param-groups-number').fill('9');
  await page.locator('#diagram [data-pick="groups"]').click();
  await expect(page.locator('#param-groups-number')).toHaveValue('5');
  await scene('Priors').click();
  await expect(page.locator('#caption')).toContainText('4.82');
  await page.locator('#diagram [data-pick="view"]').click();
  await expect(page.locator('#param-view')).toHaveValue('intervals');
});

test('leapfrog playback stops at the end of the trajectory and on leaving the lesson', async ({ page }) => {
  await page.goto('sum-to-zero/#core/ridge');
  const steps = page.locator('#param-steps-number');
  await steps.fill('38');
  await page.locator('#step').click();
  await expect(steps).toHaveValue('39');
  await page.locator('#play').click();
  await expect(steps).toHaveValue('40');
  await expect(page.locator('#play')).toHaveText('Replay path');
  await page.locator('#play').click();
  await expect(page.locator('#play')).toHaveText('Pause');
  await page.locator('#arrows [aria-label="Next lesson"]').click();
  await expect(page.locator('#playback')).toBeHidden();
  await expect(page.locator('#play')).toHaveAttribute('aria-pressed', 'false');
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
