import { test, expect } from '@playwright/test';

// A browser window, a phone on its side with a keyboard, and hardly any room.
const WINDOWS = [
  { width: 1280, height: 720 },
  { width: 844, height: 390 },
  { width: 1200, height: 310 },
];

for (const size of WINDOWS) {
  test(`a wiki link's preview fits a window of ${size.width}×${size.height}, wherever the link is`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.goto('/notes/digital-garden-philosophy');
    const link = page.locator('a.wikilink', { hasText: 'Zettelkasten' }).first(); // four lines of excerpt
    const card = page.getByRole('tooltip');

    let shortest = Infinity;
    let tallest = 0;
    for (const at of [0.25, 0.4, 0.5, 0.6, 0.8]) {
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
        const excerpt = element.lastElementChild!;
        const text = excerpt.getBoundingClientRect();
        return {
          top, bottom, height,
          windowHeight: window.innerHeight,
          coversLink: top < line.bottom && bottom > line.top,
          excerptLines: text.height / parseFloat(getComputedStyle(excerpt).lineHeight),
        };
      }, await link.elementHandle());
      expect(boxes.top).toBeGreaterThanOrEqual(0);
      expect(boxes.bottom).toBeLessThanOrEqual(boxes.windowHeight);
      expect(boxes.coversLink).toBe(false);
      // Whole lines only.
      expect(Math.abs(boxes.excerptLines - Math.round(boxes.excerptLines))).toBeLessThan(0.05);
      shortest = Math.min(shortest, boxes.height);
      tallest = Math.max(tallest, boxes.height);
    }
    // Lines are left out only when there is no room for them.
    if (size.height >= 700) expect(shortest).toBe(tallest);
    else expect(shortest).toBeLessThan(tallest);
  });
}
