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
    ['/feed.xml', []],
    ['/knowledge-graph.json', []],
  ])('%s', (pathname, expected) => {
    expect(cacheControl(pathname)).toEqual(expected);
  });
});
