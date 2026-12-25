import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

const catalogue = async code => JSON.parse(await readFile(`data/i18n/${code}.json`, 'utf8'));

for (const reader of ['ar', 'ja', 'qya']) {
  test(`${reader} gallery help, quiz setup, empty selection and practice use the reader catalogue`, async ({ page }) => {
    const english = await catalogue('en');
    const own = await catalogue(reader);
    const words = { ...english, ...own };
    for (const key of ['gallery.help', 'gallery.helpTitle', 'recitation.title']) {
      if (reader !== 'qya') expect(own[key]).toBeTruthy();
    }
    await page.addInitScript(code => localStorage.setItem('plg.reader', code), reader);
    await page.goto('/');
    await expect(page.locator('html')).toHaveAttribute('lang', reader);
    await expect(page.locator('#tool-help summary')).toHaveText(words['gallery.helpTitle']);
    await page.locator('#tool-help summary').click();
    await expect(page.locator('#tool-help p')).toHaveText(words['gallery.help']);

    await page.goto(`/drill.html?target=es&source=${reader}`);
    const drill = page.locator('#drill');
    await expect(page.locator('html')).toHaveAttribute('dir', reader === 'ar' ? 'rtl' : 'ltr');
    await expect(drill.locator('.drill-setup')).toContainText(words['recitation.title']);
    const button = key => drill.getByRole('button', { name: words[key], exact: true });
    const start = button('drill.start');
    await button('studio.allOff').click();
    await expect(start).toBeDisabled();
    await expect(drill.locator('.drill-note')).toContainText(words['drill.poolEmpty']);
    await button('studio.allOn').click();
    await drill.locator('#drill-seed').fill('catalogue');
    await start.click();
    await button('drill.reveal').click();
    await expect(button('drill.next')).toBeVisible();
  });
}
