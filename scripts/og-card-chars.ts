/**
 * Print, as a JSON array, every character the share cards can draw: titles,
 * series and book names, authors, dates and the site name. scripts/build-og-fonts.py
 * runs it to choose which characters beyond the hanzi block to bundle.
 *
 *   bun scripts/og-card-chars.ts
 *
 * It reads more than one build renders, so no build is left out. Run outside
 * production, the content layer keeps drafts, and their characters are
 * bundled before they publish. The placeholder card is included too: a site
 * whose only cards are drafts renders the placeholder in production.
 */
import { OG_SKIPPED_TEXT, ogCardText } from '../src/lib/og-card';
import { getOgCards, placeholderOgCard } from '../src/lib/og-images';

const chars = new Set<string>();
for (const card of [...getOgCards().values(), placeholderOgCard()]) {
  for (const { text } of ogCardText(card)) {
    // Skip what Satori skips, no more: build-og-fonts.py then reports any other
    // space (U+1680, a form feed) it can't bundle.
    for (const ch of text) if (!OG_SKIPPED_TEXT.has(ch)) chars.add(ch);
  }
}
process.stdout.write(`${JSON.stringify([...chars].sort())}\n`);
