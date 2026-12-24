import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'bun:test';

/**
 * Next.js REPLACES a parent's `alternates` / `twitter` objects instead of
 * merging them, so a route that hand-builds `alternates: { … }` silently
 * drops the site's RSS/Atom autodiscovery links. Routes go through
 * `withSiteAlternates()` / `buildArticleMetadata()` (or
 * `buildRedirectMetadata()` for redirect stubs) from src/lib/metadata.ts.
 */

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walk(full);
    return /\.(ts|tsx)$/.test(entry.name) && !/\.test\./.test(entry.name) ? [full] : [];
  });
}

const routeFiles = walk('src/app').filter((f) => !f.endsWith('sitemap.ts'));
const read = (f: string) => fs.readFileSync(f, 'utf8');

describe('metadata helper guard', () => {
  test('no route hand-builds an alternates object', () => {
    const offenders = routeFiles.filter((f) => /alternates:\s*\{/.test(fs.readFileSync(f, 'utf8')));
    expect(offenders).toEqual([]);
  });

  test('every route that renders a RedirectPage marks it with buildRedirectMetadata', () => {
    const offenders = routeFiles.filter((f) => {
      const src = fs.readFileSync(f, 'utf8');
      return src.includes('<RedirectPage') && !src.includes('buildRedirectMetadata(');
    });
    expect(offenders).toEqual([]);
  });

  /**
   * The same page kind is served by an unprefixed route and by a [slug]
   * catch-all, so metadata written in a route file soon says something else
   * than its counterpart. page-metadata.ts has one function per kind.
   */
  test('routes that serve both language trees take their metadata from page-metadata.ts', () => {
    const routes = [
      'posts/page.tsx', 'posts/page/[page]/page.tsx', 'posts/[slug]/page.tsx',
      'series/page.tsx', 'series/[slug]/page.tsx', 'series/[slug]/page/[page]/page.tsx',
      'books/page.tsx', 'books/[slug]/page.tsx', 'books/[slug]/[...chapter]/page.tsx',
      'notes/page.tsx', 'notes/page/[page]/page.tsx', 'notes/[slug]/page.tsx',
      '[slug]/page.tsx', '[slug]/page/[page]/page.tsx',
      '[slug]/[postSlug]/page.tsx', '[slug]/[postSlug]/[...rest]/page.tsx',
    ];
    const offenders = routes.filter((r) => {
      const src = read(path.join('src/app', r));
      return !src.includes("from '@/lib/page-metadata'") || /buildArticleMetadata\(|createListingMetadata\(/.test(src);
    });
    expect(offenders).toEqual([]);
  });

  /**
   * Owners may write baseUrl with or without a trailing slash, so appending a
   * path to it gives `//` on some sites. absoluteUrl() / absolutePageUrl() /
   * getSiteUrl() from src/lib/urls.ts handle both; `new URL(baseUrl)` is fine.
   */
  test('no file builds a URL from the raw baseUrl', () => {
    const offenders = walk('src')
      .filter((f) => f !== path.join('src', 'lib', 'urls.ts'))
      .filter((f) => /siteConfig\.baseUrl/.test(read(f).replace(/new URL\(siteConfig\.baseUrl\)/g, '')));
    expect(offenders).toEqual([]);
  });
});
