import { test, expect, type Page } from '@playwright/test';
import { getPostsBasePath } from '../../../src/lib/urls';

// The zoom lives in the root layout, which stays while the pages change.
const POST = `/${getPostsBasePath()}/kitchen-sink`;
const DIALOG = 'dialog[data-image-zoom]';

/** Reach the post by a link, so that Back returns without a page load. */
async function openPost(page: Page) {
  await page.goto('/archive');
  await page.evaluate(() => { document.documentElement.dataset.sameDocument = 'true'; });
  const link = page.locator(`main a[href^="${POST}"]`).first();
  // Its click works from the moment React has taken the page over.
  await expect(async () => {
    await link.click({ timeout: 1000 });
    await page.waitForURL(url => url.pathname.startsWith(POST), { timeout: 3000 });
  }).toPass();
  const image = page.locator('img[data-zoomable="true"]').first();
  await image.scrollIntoViewIfNeeded();
  return image;
}

async function goBack(page: Page) {
  await page.evaluate(() => history.back());
  await page.waitForURL(url => url.pathname.startsWith('/archive'));
  await expect(page.locator('html')).toHaveAttribute('data-same-document', 'true');
}

test('Back closes an open image', async ({ page }) => {
  const image = await openPost(page);
  await image.click();
  await expect(page.locator(DIALOG)).toBeVisible();

  await goBack(page);
  await expect(page.locator(DIALOG)).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.style.overflow)).not.toBe('hidden');
});

test('an image that is still loading its dialog does not open on the next page', async ({ page }) => {
  const image = await openPost(page);
  let release = () => {};
  const released = new Promise<void>(resolve => { release = resolve; });
  let held = 0;
  await page.route(/\.js(\?|$)/, async route => {
    held++;
    await released;
    await route.continue();
  });
  await image.click();
  await expect.poll(() => held).toBeGreaterThan(0);

  await goBack(page);
  const loaded = page.waitForEvent('requestfinished', request => /\.js(\?|$)/.test(request.url()));
  release();
  await loaded;
  await page.waitForTimeout(500); // as long as React could take to show it
  await expect(page.locator(DIALOG)).toHaveCount(0);
});

test('an image opens once the network is back after a failed download', async ({ page }) => {
  await page.goto(POST);
  await page.waitForLoadState('networkidle');
  let offline = true;
  let failed = 0;
  await page.route(/\.js(\?|$)/, async route => {
    if (!offline) return route.continue();
    failed++;
    await route.abort();
  });
  const image = page.locator('img[data-zoomable="true"]').first();
  await image.click();
  await expect.poll(() => failed).toBeGreaterThan(0);
  await page.waitForTimeout(500); // the pointer's download and the click's own have both failed
  await expect(page.locator(DIALOG)).toHaveCount(0);

  offline = false;
  await image.click();
  await expect(page.locator(DIALOG)).toBeVisible();
});
