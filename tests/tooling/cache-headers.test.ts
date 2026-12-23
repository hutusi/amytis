import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'bun:test';

interface VercelConfig {
  headers: { source: string; headers: { key: string; value: string }[] }[];
}

const config = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'vercel.json'), 'utf8')) as VercelConfig;

/** Cache-Control of every rule matching a path. The sources only use groups that mean the same in a plain RegExp. */
const cacheControl = (pathname: string) =>
  config.headers
    .filter(rule => new RegExp(`^${rule.source}$`).test(pathname))
    .flatMap(rule => rule.headers.filter(h => h.key === 'Cache-Control').map(h => h.value));

const IMMUTABLE = 'public, max-age=31536000, immutable';
const IMAGE = 'public, max-age=86400, stale-while-revalidate=604800';

describe('the nginx and Caddy examples', () => {
  test.each(['nginx.conf.example', 'docs/deployment.md'])('%s caches only the versioned KaTeX folder of /vendor/', (file) => {
    const rules = fs.readFileSync(path.join(process.cwd(), file), 'utf8')
      .split('\n')
      .filter(line => /^\s*(location|@\w+ path)/.test(line) && line.includes('/vendor'));
    expect(rules.length).toBeGreaterThan(0);
    for (const rule of rules) expect(rule).toContain('^/vendor/katex/\\d');
  });
});

describe('vercel.json cache headers', () => {
  test.each([
    // Hashed or versioned paths never change content. One rule each: with two,
    // the winner would depend on their order.
    ['/_next/static/chunks/app-1a2b.js', [IMMUTABLE]],
    ['/_next/static/media/photo.3c4d.png', [IMMUTABLE]],
    ['/vendor/katex/0.19.1/katex.min.css', [IMMUTABLE]],
    ['/vendor/katex/0.19.1/fonts/KaTeX_Main-Regular.woff2', [IMMUTABLE]],
    // Images keep their name across edits. The optimizer writes .WEBP.
    ['/icon.svg', [IMAGE]],
    ['/posts/my-post/images/a.jpg', [IMAGE]],
    ['/posts/我的文章/images/图.png', [IMAGE]],
    ['/posts/my-post/images/nextImageExportOptimizer/a-opt-640.WEBP', [IMAGE]],
    ['/pagefind/pagefind.js', ['public, max-age=3600']],
    // Pages, their payloads and feeds must stay fresh.
    ['/posts/my-post/', []],
    ['/posts/my-post/index.txt', []],
    ['/posts/notes-on-png/', []],
    // A series may be called "vendor", and a post in it "katex".
    ['/vendor/', []],
    ['/vendor/intro/', []],
    ['/vendor/intro/index.txt', []],
    ['/vendor/katex/', []],
    ['/vendor/katex/index.txt', []],
    ['/feed.xml', []],
    ['/knowledge-graph.json', []],
  ])('%s', (pathname, expected) => {
    expect(cacheControl(pathname)).toEqual(expected);
  });
});
