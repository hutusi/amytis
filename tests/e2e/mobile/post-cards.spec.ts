import { test, expect } from '@playwright/test';
import { getPostsBasePath } from '../../../src/lib/urls';

// Phone cards have a fixed height and cut what doesn't fit. What gives way must
// be the second lines and the tags that wrap, never the title.
for (const route of [`/${getPostsBasePath()}`, `/zh/${getPostsBasePath()}`]) {
  test(`post cards on ${route} show a whole line of title and excerpt, and one row of tags`, async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) >= 640, 'cards grow with their content from 640px up');
    await page.goto(route);

    const cards = await page.locator('article .ink-card').evaluateAll(elements => elements.map(card => {
      const box = (element: Element) => element.getBoundingClientRect();
      const lines = (element: Element) => box(element).height / parseFloat(getComputedStyle(element).lineHeight);
      const title = card.querySelector('h3')!;
      const excerpt = card.querySelector('p');
      const tags = [...card.querySelectorAll('a[href*="/tags/"]')];
      const row = tags[0]?.parentElement;
      return {
        title: title.textContent,
        titleLines: lines(title),
        excerptLines: excerpt ? lines(excerpt) : 1,
        // The first row is whole, inside the card, and no other row shows.
        tagsCut: row ? box(row).bottom > box(card).bottom || box(tags[0]).bottom > box(row).bottom : false,
        rowsShown: new Set(tags.filter(tag => box(tag).top < box(row!).bottom).map(tag => Math.round(box(tag).top))).size,
      };
    }));

    expect(cards.length).toBeGreaterThan(0);
    for (const card of cards) {
      expect(card.titleLines, `title of "${card.title}"`).toBeGreaterThan(0.95);
      expect(card.excerptLines, `excerpt of "${card.title}"`).toBeGreaterThan(0.95);
      expect(card.tagsCut, `tags of "${card.title}"`).toBe(false);
      expect(card.rowsShown, `rows of tags of "${card.title}"`).toBeLessThanOrEqual(1);
    }
  });
}
