import { test, expect, type Page } from '@playwright/test';
const ask = async (page: Page, q: string) => {
  await page.getByLabel('Ask FinQuery').fill(q);
  await page.getByLabel('Ask FinQuery').press('Enter');
  await expect(page.getByLabel('Regenerate response')).toBeVisible();
};
const shot = async (page: Page, name: string) => {
  await page.mouse.move(2, 2);
  await page.waitForTimeout(500);
  await page.screenshot({ path: '../docs/' + name + '.png' });
};
test('lookup, follow-up, calculation, citation, saved chat and reload', async ({ page }) => {
  await page.goto('/');
  await shot(page, 'welcome');
  await ask(page, 'What was Infosys consolidated revenue in FY25?');
  await expect(page.locator('article')).toContainText('1,62,990');
  await page.getByLabel('Ask FinQuery').fill('How much did it grow?');
  await page.getByRole('button', { name: /Infosys FY2025 · p. 31/ }).click();
  await expect(page.getByText(/Printed 58/)).toBeVisible();
  await expect(page.locator('canvas')).toHaveAttribute('width', /\d{4}/);
  await page.getByLabel('Close', { exact: true }).click();
  await expect(page.getByLabel('Ask FinQuery')).toHaveValue('How much did it grow?');
  await ask(page, 'How much did it grow?');
  await page.getByText('Show calculation', { exact: true }).click();
  await expect(page.locator('article').last()).toContainText('6.06%');
  await shot(page, 'growth');
  await ask(page, 'What about standalone?');
  await expect(page.locator('article').last()).toContainText('5.94%');
  await page.getByLabel('Save chat').click();
  await page.getByText('Saved conversations').click();
  await expect(page.locator('dialog')).toContainText('Infosys');
  await page.keyboard.press('Escape');
  await page.reload();
  await expect(page.locator('article')).toHaveCount(3);
  await page.getByLabel('Regenerate response').click();
  await expect(page.getByLabel('Regenerate response')).toBeVisible();
  await expect(page.locator('article')).toHaveCount(3);
});
test('comparison, chart, search and rename', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.goto('/');
  await ask(page, 'Compare Infosys and TCS revenue growth.');
  await expect(page.locator('table')).toContainText('5.99%');
  await expect(page.locator('.recharts-bar-rectangle')).toHaveCount(2);
  await page.waitForTimeout(1000);
  await shot(page, 'comparison');
  await page.locator('.history.selected .more').click();
  await page.getByText('Rename', { exact: true }).click();
  await page.getByLabel('Chat title').fill('Issuer comparison');
  await page.getByRole('button', { name: 'Rename', exact: true }).click();
  await page.getByText('Search chats').click();
  await page.getByLabel('Search', { exact: true }).fill('Issuer');
  await expect(page.locator('dialog')).toContainText('Issuer comparison');
});
test('upload, review, cite and delete an annual report', async ({ page }) => {
  await page.goto('/');
  await page.locator('input[type=file]').setInputFiles('../data/fixtures/orchard.pdf');
  await expect(page.getByLabel('Remove attachment')).toBeVisible({ timeout: 60000 });
  await page.getByText('Financial documents').click();
  await page.locator('.doc').filter({ hasText: 'orchard.pdf' }).getByText('Review values').click();
  const row = page.locator('details').filter({ hasText: 'revenue · 2025' }).first();
  await row.locator('summary').click();
  await row.getByLabel('Company').fill('Orchard');
  await row.getByRole('button', { name: 'Approve' }).click();
  await expect(row).toContainText('verified');
  await page.getByLabel('Close', { exact: true }).click();
  await ask(page, 'What was FY25 revenue?');
  await expect(page.locator('article')).toContainText('120 crore');
  await page.locator('.sources button').click();
  await expect(page.locator('canvas')).toHaveAttribute('width', /\d{4}/);
  await shot(page, 'reviewed-source');
  await page.keyboard.press('Escape');
  await page.getByText('Financial documents').click();
  await page.getByLabel('Delete orchard.pdf').click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.locator('article')).toContainText('removed');
});
test('stop, regenerate, copy, bookmark and delete a chat', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.goto('/');
  const field = page.getByLabel('Ask FinQuery');
  await field.fill('Compare Infosys and TCS net profit margin for FY25');
  // Simulate a slow final network delivery. The real API already committed the answer.
  let release!: () => void;
  const buffered = new Promise<void>((done) => {
    release = done;
  });
  let completed!: () => void;
  const committed = new Promise<void>((done) => {
    completed = done;
  });
  await page.route(
    '**/api/chat',
    async (route) => {
      const response = await route.fetch();
      completed();
      await buffered;
      await route.fulfill({ response }).catch(() => {});
    },
    { times: 1 },
  );
  await field.press('Enter');
  await committed;
  await Promise.all([
    page.waitForResponse((r) => r.url().includes('/cancel/')),
    page.getByLabel('Stop generation').click(),
  ]);
  release();
  await expect(page.locator('article')).toContainText('incomplete');
  await page.reload();
  await expect(page.locator('article')).toContainText('incomplete');
  await page.getByLabel('Regenerate response').click();
  await expect(page.locator('table')).toContainText('19.11%');
  await page.getByLabel('Copy response').click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain('16.41%');
  await page.getByLabel('Save chat').click();
  await page.getByLabel('Remove bookmark').click();
  await page.locator('.history.selected .more').click();
  await page.getByText('Delete', { exact: true }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.locator('h1')).toBeVisible();
  await page.getByText('Settings', { exact: true }).click();
  await page.getByLabel('Appearance').selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByLabel('Appearance').selectOption('light');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

for (const width of [390, 768, 1440])
  test('responsive navigation, theme and calculator ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/');
    if (width <= 768) {
      await page.getByLabel('Open sidebar').click();
      await page.getByLabel('Collapse sidebar').click();
    }
    await page.getByLabel('Toggle theme').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    if (width === 390) await shot(page, 'mobile');
    await page.getByText('Calculator', { exact: true }).click();
    await page.getByLabel('profit', { exact: true }).fill('50');
    await page.getByLabel('revenue', { exact: true }).fill('200');
    await page.getByRole('button', { name: 'Calculate', exact: true }).click();
    await expect(page.locator('dialog')).toContainText('25.00%');
    await page.keyboard.press('Escape');
    await ask(page, 'Infosys revenue growth FY25');
    await page.locator('.sources button').first().click();
    await expect(page.locator('canvas')).toHaveAttribute('width', /\d{4}/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await page.keyboard.press('Escape');
    await page.getByLabel('Toggle theme').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  });
