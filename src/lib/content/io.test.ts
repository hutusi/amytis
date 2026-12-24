import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, spyOn, test } from 'bun:test';
import { parseSlugAndDate, assertSafeSeriesSlug, contentFingerprint, isMarkdownFilename, isRstFilename } from './io';

describe('content/io', () => {
  test('every fs.readFileSync in src/lib/content/ goes through readUtf8File', () => {
    // readUtf8File carries the /* turbopackIgnore: true */ annotation that
    // keeps Turbopack from mis-bundling content reads. A bare
    // fs.readFileSync anywhere else in the content layer loses it silently.
    const contentDir = path.join(process.cwd(), 'src', 'lib', 'content');
    const offenders: string[] = [];
    for (const name of fs.readdirSync(contentDir)) {
      if (!name.endsWith('.ts') || name.endsWith('.test.ts') || name === 'io.ts') continue;
      const source = fs.readFileSync(/* turbopackIgnore: true */ path.join(contentDir, name), 'utf8');
      if (/fs\.readFileSync/.test(source)) {
        offenders.push(name);
      }
    }
    expect(offenders).toEqual([]);
  });

  test('parseSlugAndDate splits date-prefixed file names', () => {
    expect(parseSlugAndDate('2026-01-03-hello-world')).toEqual({
      dateFromFileName: '2026-01-03',
      slug: 'hello-world',
    });
    expect(parseSlugAndDate('no-date-prefix')).toEqual({ slug: 'no-date-prefix' });
  });

  test('filename format detection', () => {
    expect(isMarkdownFilename('a.md')).toBe(true);
    expect(isMarkdownFilename('a.mdx')).toBe(true);
    expect(isMarkdownFilename('a.rst')).toBe(false);
    expect(isRstFilename('a.rst')).toBe(true);
    expect(isRstFilename('a.md')).toBe(false);
  });

  test('contentFingerprint notices content files added, removed, renamed or edited (by size or time), and nothing else', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'amytis-fingerprint-'));
    try {
      const post = path.join(root, 'posts', 'deep', 'index.mdx');
      fs.mkdirSync(path.dirname(post), { recursive: true });
      fs.writeFileSync(post, 'one');
      const seen = [contentFingerprint(root)];
      const changes: [string, () => void][] = [
        ['edited, same size', () => { fs.writeFileSync(post, 'two'); fs.utimesSync(post, 1, 1); }],
        ['edited, same time', () => { fs.writeFileSync(post, 'three'); fs.utimesSync(post, 1, 1); }],
        ['added', () => fs.writeFileSync(path.join(root, 'new.rst'), 'x')],
        ['renamed', () => fs.renameSync(path.join(root, 'new.rst'), path.join(root, 'moved.rst'))],
        ['removed', () => fs.rmSync(post)],
      ];
      for (const [name, change] of changes) {
        change();
        const next = contentFingerprint(root);
        expect([name, seen.includes(next)]).toEqual([name, false]);
        seen.push(next);
      }
      fs.writeFileSync(path.join(root, 'posts', 'image.png'), 'x');
      expect(contentFingerprint(root)).toBe(seen.at(-1)!);
      expect(contentFingerprint(path.join(root, 'missing'))).toBe('');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test.each([
    ['removed', () => {}],
    ['replaced by a file', (folder: string) => fs.writeFileSync(folder, 'x')],
  ])('contentFingerprint copes with a folder %s while it scans', (_name, replace) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'amytis-fingerprint-'));
    const doomed = path.join(root, 'doomed');
    fs.mkdirSync(doomed);
    fs.writeFileSync(path.join(root, 'kept.md'), 'x');
    const readdirSync = fs.readdirSync;
    // Its parent has been listed by the time it is read itself.
    const spy = spyOn(fs, 'readdirSync').mockImplementation(((dir: string, options: never) => {
      if (dir === doomed) {
        fs.rmSync(doomed, { recursive: true });
        replace(doomed);
      }
      return readdirSync(dir, options);
    }) as never);
    try {
      expect(contentFingerprint(root)).toContain('kept.md');
      expect(spy).toHaveBeenCalledWith(doomed, expect.anything());
    } finally {
      spy.mockRestore();
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  test('assertSafeSeriesSlug rejects traversal attempts', () => {
    expect(() => assertSafeSeriesSlug('..')).toThrow();
    expect(() => assertSafeSeriesSlug('a/b')).toThrow();
    expect(() => assertSafeSeriesSlug('/abs')).toThrow();
    expect(() => assertSafeSeriesSlug('')).toThrow();
    expect(() => assertSafeSeriesSlug('valid-series')).not.toThrow();
  });
});
