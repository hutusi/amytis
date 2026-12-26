import { test, expect } from '@playwright/test';

// A browser window, a phone on its side with a keyboard, and hardly any room.
const WINDOWS = [
  // Four lines of excerpt.
  { width: 1280, height: 720, note: 'digital-garden-philosophy', text: 'Zettelkasten' },
  { width: 844, height: 390, note: 'digital-garden-philosophy', text: 'Zettelkasten' },
  { width: 1200, height: 310, note: 'digital-garden-philosophy', text: 'Zettelkasten' },
  // A title of two lines, too long even without the excerpt.
  { width: 375, height: 235, note: 'algorithms-and-data-structures', text: 'QuickSort' },
];

for (const { note, text, ...size } of WINDOWS) {
  test(`a wiki link's preview fits a window of ${size.width}×${size.height}, wherever the link is`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto(`/notes/${note}`);
    const link = page.locator('a.wikilink', { hasText: text }).first();
    const card = page.getByRole('tooltip');

    let shortest = Infinity;
    let tallest = 0;
    for (const at of [0.25, 0.4, 0.45, 0.5, 0.6, 0.8]) {
      await link.evaluate((element, share) => {
        element.blur();
        window.scrollTo({ top: element.getBoundingClientRect().top + window.scrollY - window.innerHeight * share, behavior: 'instant' });
      }, at);
      await expect(card).toHaveCount(0);
      await page.keyboard.press('Shift'); // the focus is the keyboard's
      await link.evaluate(element => element.focus({ preventScroll: true }));
      await expect(card).toBeVisible();

      const boxes = await card.evaluate((element, anchor) => {
        const { top, bottom, height } = element.getBoundingClientRect();
        const line = (anchor as Element).getClientRects()[0];
        const texts = [...element.querySelectorAll('p')];
        return {
          top, bottom, height,
          windowHeight: window.innerHeight,
          coversLink: top < line.bottom && bottom > line.top,
          lines: texts.map(text => text.getBoundingClientRect().height / parseFloat(getComputedStyle(text).lineHeight)),
        };
      }, await link.elementHandle());
      expect(boxes.top).toBeGreaterThanOrEqual(0);
      expect(boxes.bottom).toBeLessThanOrEqual(boxes.windowHeight);
      expect(boxes.coversLink).toBe(false);
      // Whole lines only, and always one of the title.
      expect(Math.round(boxes.lines[0])).toBeGreaterThanOrEqual(1);
      for (const lines of boxes.lines) expect(Math.abs(lines - Math.round(lines))).toBeLessThan(0.05);
      shortest = Math.min(shortest, boxes.height);
      tallest = Math.max(tallest, boxes.height);
    }
    // Lines are left out only when there is no room for them.
    if (size.height >= 700) expect(shortest).toBe(tallest);
    else expect(shortest).toBeLessThan(tallest);
  });
}

test("a wiki link's preview shows once the network is back after a failed download", async ({ page }) => {
  await page.goto('/notes/digital-garden-philosophy');
  await page.waitForLoadState('networkidle');
  let offline = true;
  let failed = 0;
  await page.route(/\.js(\?|$)/, async route => {
    if (!offline) return route.continue();
    failed++;
    await route.abort();
  });
  const link = page.locator('a.wikilink').first();
  await link.hover();
  await expect.poll(() => failed).toBeGreaterThan(0);
  await page.waitForTimeout(400); // longer than the card takes to open
  await expect(page.getByRole('tooltip')).toHaveCount(0);

  await page.mouse.move(0, 0);
  await page.waitForTimeout(400); // and to close
  offline = false;
  await link.hover();
  await expect(page.getByRole('tooltip')).toBeVisible();
});
