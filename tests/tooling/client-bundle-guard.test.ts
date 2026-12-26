import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'bun:test';

/**
 * Bytes that every page would download again if they crept back in. Each
 * case names what it cost and where the reasoning lives.
 */
// Search.tsx (in the navbar on every page) may import SearchPanel only
// dynamically, and its types; a value import of the panel or what only the
// panel needs would put the whole results UI back on every page.
const PANEL_ONLY = ['@/components/SearchPanel', '@/components/SearchResults', '@/hooks/usePagefind', '@/lib/search-utils'];
const staticValueImports = (source: string) =>
  [...source.matchAll(/^import\s+(?!type\b)[^;]*?from\s+['"]([^'"]+)['"]/gm)].map((m) => m[1]);

/** Everything `entry` imports for its value, directly or through other files of ours. Paths have forward slashes, on Windows too. */
function reachable(entry: string, seen = new Set<string>()): Set<string> {
  if (seen.has(entry)) return seen;
  seen.add(entry);
  for (const spec of staticValueImports(fs.readFileSync(entry, 'utf8'))) {
    const base = spec.startsWith('@/') ? path.posix.join('src', spec.slice(2)) : spec.startsWith('.') ? path.posix.join(path.posix.dirname(entry), spec) : null;
    const file = base && ['', '.tsx', '.ts', '/index.tsx', '/index.ts'].map((ext) => base + ext).find((f) => /\.tsx?$/.test(f) && fs.existsSync(f));
    if (file) reachable(file, seen);
    else seen.add(spec);
  }
  return seen;
}

describe('client bundle guards', () => {
  test('tailwind-merge stays out: cn() is clsx-only', () => {
    // It cost 8.6KB gzip on most pages for a single class conflict; see the
    // doc comment in src/lib/cn.ts before reaching for it again.
    const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    expect(Object.keys(deps)).not.toContain('tailwind-merge');
  });

  test.each(['src/components/Search.tsx', 'src/components/Navbar.tsx'])(
    '%s loads the search panel only on demand',
    (file) => {
      const source = fs.readFileSync(file, 'utf8');
      expect(staticValueImports(source).filter((spec) => PANEL_ONLY.includes(spec))).toEqual([]);
      if (file.endsWith('Search.tsx')) expect(source).toContain("import('@/components/SearchPanel')");
    },
  );

  test('slide decks load their interactive runtime only on demand', () => {
    // Client components imported by MarkdownRenderer share one chunk per
    // route, so a static import would ship the runtime to every article
    // page; only pages that render a deck should fetch it (docs/SLIDES.md).
    const deck = fs.readFileSync('src/components/SlideDeck.tsx', 'utf8');
    expect(deck).not.toMatch(/^['"]use client['"]/m);
    const gate = fs.readFileSync('src/components/SlideDeckControls.tsx', 'utf8');
    expect(gate).toContain("import('@/components/SlideDeckRuntime')");
    for (const file of ['src/components/MarkdownRenderer.tsx', 'src/components/markdown-components.tsx', 'src/components/SlideDeck.tsx', 'src/components/SlideDeckControls.tsx']) {
      expect(staticValueImports(fs.readFileSync(file, 'utf8'))).not.toContain('@/components/SlideDeckRuntime');
    }
    // A CSS import anywhere in the article module graph is linked on every
    // article page (the KaTeX lesson in CLAUDE.md).
    for (const file of ['src/components/SlideDeck.tsx', 'src/components/SlideDeckControls.tsx', 'src/components/SlideDeckRuntime.tsx']) {
      expect(fs.readFileSync(file, 'utf8')).not.toMatch(/^import\s+[^;]*['"][^'"]+\.css['"]/m);
    }
  });

  test('embeds load their theme and auto-height runtime only on demand', () => {
    // Same reasoning as slide decks: MarkdownRenderer imports the gate on
    // every article page, so only pages with a local demo (docs/EMBEDS.md)
    // should fetch the runtime.
    const gate = fs.readFileSync('src/components/EmbedControls.tsx', 'utf8');
    expect(gate).toContain("import('@/components/EmbedRuntime')");
    for (const file of ['src/components/MarkdownRenderer.tsx', 'src/components/markdown-components.tsx', 'src/components/EmbedControls.tsx']) {
      expect(staticValueImports(fs.readFileSync(file, 'utf8'))).not.toContain('@/components/EmbedRuntime');
    }
    for (const file of ['src/components/EmbedControls.tsx', 'src/components/EmbedRuntime.tsx']) {
      expect(fs.readFileSync(file, 'utf8')).not.toMatch(/^import\s+[^;]*['"][^'"]+\.css['"]/m);
    }
  });

  test('wiki links load their preview card only on demand', () => {
    // Same reasoning as slide decks: every article page carries the link
    // component, and only a hover or a keyboard focus needs the card.
    const gate = fs.readFileSync('src/components/WikilinkPreview.tsx', 'utf8');
    expect(gate).toContain("import('@/components/WikilinkCard')");
    for (const file of ['src/components/MarkdownRenderer.tsx', 'src/components/markdown-components.tsx', 'src/components/WikilinkPreview.tsx']) {
      expect(staticValueImports(fs.readFileSync(file, 'utf8'))).not.toContain('@/components/WikilinkCard');
    }
  });

  test("a note's connections are drawn without d3 or a client component", () => {
    // d3 is most of /graph's 82KB, and the small graph is static markup.
    const source = fs.readFileSync('src/components/Connections.tsx', 'utf8');
    expect(source).not.toMatch(/^['"]use client['"]/m);
    expect(staticValueImports(source).filter((spec) => /d3|KnowledgeGraph/.test(spec))).toEqual([]);
  });

  // The layout is on every page, and the home page is where most visits
  // start. Together these four were 13KB of its JavaScript.
  test.each(['src/app/layout.tsx', 'src/components/page-bodies/HomeBody.tsx'])(
    '%s brings in nothing that few pages use',
    (entry) => {
      const loaded = [...reachable(entry)];
      expect(loaded.length).toBeGreaterThan(20);
      // Icons drawn on every page are inline SVG; next/script's loader costs
      // more than the two attributes it saves (see Analytics.tsx).
      expect(loaded.filter((spec) => /^(react-icons|next\/script)\b/.test(spec))).toEqual([]);
      expect(loaded).not.toContain('src/components/ImageZoomDialog.tsx');
      expect(loaded).not.toContain('src/components/OutdatedBrowserNotice.tsx');
    },
  );

  test('the image zoom and the browser notice still load on demand', () => {
    expect(fs.readFileSync('src/components/ImageZoom.tsx', 'utf8')).toContain("import('@/components/ImageZoomDialog')");
    expect(fs.readFileSync('src/components/BrowserDetectionBanner.tsx', 'utf8')).toContain("import('@/components/OutdatedBrowserNotice')");
  });

  test('the import walk follows our own files and names packages', () => {
    const loaded = reachable('src/components/ExternalLinkIcon.tsx');
    expect(loaded).toContain('react-icons/lu');
    expect(reachable('src/app/layout.tsx')).toContain('src/components/NavDropdown.tsx');
  });

  test('the import scan sees value imports and skips type-only ones', () => {
    expect(staticValueImports(`import SearchPanel from '@/components/SearchPanel';`)).toEqual(['@/components/SearchPanel']);
    expect(staticValueImports(`import { usePagefind } from '@/hooks/usePagefind';`)).toEqual(['@/hooks/usePagefind']);
    expect(staticValueImports(`import type { SearchPanelHandle } from '@/components/SearchPanel';`)).toEqual([]);
  });
});
