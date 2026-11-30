/**
 * Print, as a JSON array, every character the share cards draw: titles,
 * series and book names, authors, dates and the site name, or the placeholder
 * card when there are none. scripts/build-og-fonts.py runs it to choose which
 * characters beyond the hanzi block to bundle, so it bundles exactly what the
 * build's [og] warning checks.
 *
 *   bun scripts/og-card-chars.ts
 */
import { ogCardText } from '../src/lib/og-card';
import { getRenderedOgCards } from '../src/lib/og-images';

const chars = new Set<string>();
for (const card of getRenderedOgCards()) {
  for (const text of ogCardText(card)) {
    for (const ch of text) if (!/\s/u.test(ch)) chars.add(ch);
  }
}
process.stdout.write(`${JSON.stringify([...chars].sort())}\n`);
