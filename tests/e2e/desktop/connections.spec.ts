import { test, expect } from '@playwright/test';

test('the keyboard brings each page of the connections graph into view', async ({ page }) => {
  // The sidebar scrolls when it is higher than the window.
  await page.setViewportSize({ width: 1200, height: 385 });
  await page.goto('/notes/digital-garden-philosophy');
  const graph = page.locator('aside nav[aria-label="Connections"]');
  const count = await graph.locator('ul a').count();
  expect(count).toBeGreaterThan(2);

  await graph.getByRole('link', { name: 'Full graph' }).focus();
  for (let i = 0; i < count; i++) {
    await page.keyboard.press('Tab');
    const link = graph.locator('ul a').nth(i);
    await expect(link).toBeFocused();
    await expect(link.locator('.truncate')).toBeInViewport({ ratio: 0.99 });
  }
});
