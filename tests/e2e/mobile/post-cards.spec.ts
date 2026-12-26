import { test, expect } from '@playwright/test';
import { getPostsBasePath } from '../../../src/lib/urls';

// Phone cards have a fixed height. What doesn't fit must be left out by the line
// or by the row of tags, never cut through the letters.
const POSTS = `/${getPostsBasePath()}`;
for (const route of [POSTS, `${POSTS}/page/2`, `/zh${POSTS}`]) { // page 2 has cards without tags
  test(`post cards on ${route} show whole lines of text, and one row of tags`, async ({ page }) => {
    test.skip((page.viewportSize()?.width ?? 0) >= 640, 'cards grow with their content from 640px up');
    await page.goto(route);

    const cards = await page.locator('article .ink-card').evaluateAll(elements => elements.map(card => {
      const box = (element: Element) => element.getBoundingClientRect();
      const lines = (element: Element) => box(element).height / parseFloat(getComputedStyle(element).lineHeight);
      const title = card.querySelector('h3')!;
      const excerpt = card.querySelector('p');
      const tags = [...card.querySelectorAll('a[href*="/tags/"]')];
      const row = tags[0]?.parentElement;
      const parts = [title, excerpt, tags[0]].filter(part => !!part).map(box);
      return {
        title: title.textContent,
        lines: [title, excerpt].filter(part => !!part).map(lines),
        // From top to bottom, clear of each other and inside the card.
        inOrder: parts.every((part, i) => part.bottom <= (parts[i + 1]?.top ?? box(card).bottom) + 0.5),
        rowsShown: new Set(tags.filter(tag => box(tag).top < box(row!).bottom).map(tag => Math.round(box(tag).top))).size,
      };
    }));

    expect(cards.length).toBeGreaterThan(0);
    for (const card of cards) {
      for (const lines of card.lines) {
        expect(Math.round(lines), `"${card.title}"`).toBeGreaterThanOrEqual(1);
        expect(Math.abs(lines - Math.round(lines)), `"${card.title}" shows ${lines} lines`).toBeLessThan(0.05);
      }
      expect(card.inOrder, `"${card.title}"`).toBe(true);
      expect(card.rowsShown, `rows of tags of "${card.title}"`).toBeLessThanOrEqual(1);
    }
  });
}
