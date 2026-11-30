import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { describe, expect, test } from 'bun:test';
import { readCmap } from '@/lib/font-cmap';
import { ogCardText } from '@/lib/og-card';
import { placeholderOgCard } from '@/lib/og-images';

/**
 * Share cards render through next/og (Satori), which reads only ttf, otf and
 * woff. A woff2 here fails at build time; a missing CJK font silently sends
 * every Chinese glyph to Google Fonts during the build. See
 * scripts/build-og-fonts.py.
 */
const FONTS = [
  ['LibreBaskerville-Bold.ttf', 'truetype'],
  ['Inter-Regular.ttf', 'truetype'],
  ['Inter-Bold.ttf', 'truetype'],
  ['NotoSerifSC-Bold.otf', 'opentype'],
] as const;

function signature(file: string): string {
  const head = fs.readFileSync(`src/fonts/og/${file}`).subarray(0, 4);
  if (head.equals(Buffer.from([0, 1, 0, 0]))) return 'truetype';
  return head.toString('latin1') === 'OTTO' ? 'opentype' : head.toString('latin1');
}

describe('share-card fonts', () => {
  test.each(FONTS)('%s is %s, not woff2', (file, kind) => {
    expect(signature(file)).toBe(kind);
  });

  test('the CJK font is the hanzi-block subset, not the 12MB upstream file', () => {
    const { size } = fs.statSync('src/fonts/og/NotoSerifSC-Bold.otf');
    expect(size).toBeGreaterThan(5_000_000);
    expect(size).toBeLessThan(9_000_000);
  });

  test('the CJK font draws the whole CJK Unified Ideographs block, rare hanzi such as 昇 included', () => {
    const covered = readCmap(fs.readFileSync('src/fonts/og/NotoSerifSC-Bold.otf'));
    let block = 0;
    for (let cp = 0x4e00; cp <= 0x9fff; cp++) if (covered.has(cp)) block++;
    expect(block).toBeGreaterThanOrEqual(20_000);
    // 中 is in GB2312; 昇, 喆 and 犇 are not, and once came from Google Fonts.
    for (const ch of '中昇喆犇，。《》') expect(covered.has(ch.codePointAt(0)!)).toBe(true);
  });

  test('ships its license', () => {
    expect(fs.readFileSync('src/fonts/og/OFL.txt', 'utf8')).toContain('SIL OPEN FONT LICENSE Version 1.1');
  });
});

describe('scripts/og-card-chars.ts', () => {
  test('prints, for build-og-fonts.py, the characters of every card, drafts and the placeholder included', () => {
    const result = spawnSync('bun', ['scripts/og-card-chars.ts'], { encoding: 'utf8' });
    expect(result.status).toBe(0);
    const chars = new Set(JSON.parse(result.stdout) as string[]);
    // From a real card's title, a draft's title, and the placeholder's text.
    for (const ch of '中文测试文章DraftPost') expect(chars.has(ch)).toBe(true);
    for (const { text } of ogCardText(placeholderOgCard())) {
      for (const ch of text) if (ch.trim()) expect(chars.has(ch)).toBe(true);
    }
  }, 30_000);
});
