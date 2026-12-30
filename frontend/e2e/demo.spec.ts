import { test, expect } from '@playwright/test';
test.skip(!process.env.RECORD_DEMO, 'Set RECORD_DEMO=1 to create the optional offline walkthrough.');
test('record the presentation walkthrough', async ({ browser, baseURL }) => {
  const size = { width: 1366, height: 960 };
  const context = await browser.newContext({
    viewport: size,
    baseURL,
    recordVideo: { dir: 'test-results/video', size },
  });
  const page = await context.newPage();
  const video = page.video()!;
  const pause = (ms = 1700) => page.waitForTimeout(ms);
  const input = page.getByLabel('Ask FinQuery');
  async function send(q: string) {
    await input.pressSequentially(q, { delay: 42 });
    await pause(350);
    await input.press('Enter');
    await expect(page.getByLabel('Regenerate response')).toBeVisible();
    await pause();
  }
  await page.goto('/');
  await pause();
  await send("What was Infosys's consolidated revenue in FY25?");
  await send('How much did it grow?');
  await page.getByText('Show calculation', { exact: true }).click();
  await page.locator('.steps').last().scrollIntoViewIfNeeded();
  await pause(2400);
  await send('What about standalone?');
  await send('Compare it with TCS.');
  await expect(page.locator('table')).toContainText('6.17%');
  await pause();
  await page.getByLabel('Save chat').click();
  await page.getByRole('button', { name: 'New chat', exact: true }).click();
  await page.locator('input[type=file]').setInputFiles('../data/fixtures/orchard.pdf');
  await expect(page.getByLabel('Remove attachment')).toBeVisible();
  await page.getByText('Financial documents').click();
  await page.locator('.doc').filter({ hasText: 'orchard.pdf' }).getByText('Review values').click();
  const row = page.locator('details').filter({ hasText: 'revenue · 2025' }).first();
  await row.locator('summary').click();
  await row.getByLabel('Company').pressSequentially('Orchard Foods', { delay: 60 });
  await pause();
  await row.getByRole('button', { name: 'Approve' }).click();
  await expect(row).toContainText('verified');
  await page.keyboard.press('Escape');
  await send('What was FY25 revenue?');
  await page.locator('.sources button').click();
  await expect(page.locator('canvas')).toHaveAttribute('width', /\d{4}/);
  await pause(2700);
  await page.keyboard.press('Escape');
  await page.getByText('Saved conversations').click();
  await pause(900);
  await page.locator('dialog .history button').first().click();
  await expect(page.locator('table')).toContainText('6.17%');
  await pause();
  await context.close();
  await video.saveAs('../docs/demo.webm');
});
