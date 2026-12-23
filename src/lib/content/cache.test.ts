import { afterEach, describe, expect, test } from 'bun:test';
import { createKeyedMemo, createMemo, createProdMemo, createRevision, getCacheEnvKey } from './cache';

const env = process.env as Record<string, string | undefined>;
const previousNodeEnv = env.NODE_ENV;

afterEach(() => {
  env.NODE_ENV = previousNodeEnv;
});

describe('content/cache', () => {
  test('getCacheEnvKey maps NODE_ENV to production/development', () => {
    env.NODE_ENV = 'production';
    expect(getCacheEnvKey()).toBe('production');
    env.NODE_ENV = 'test';
    expect(getCacheEnvKey()).toBe('development');
  });

  test('createMemo caches per env (dev included)', () => {
    const memo = createMemo<number>();
    let calls = 0;
    const compute = () => ++calls;

    env.NODE_ENV = 'test';
    expect(memo.get(compute)).toBe(1);
    expect(memo.get(compute)).toBe(1); // cached in dev

    env.NODE_ENV = 'production';
    expect(memo.get(compute)).toBe(2); // separate env slot
    expect(memo.get(compute)).toBe(2);
  });

  test('createKeyedMemo caches per key per env', () => {
    const memo = createKeyedMemo<string, number>();
    let calls = 0;

    expect(memo.get('a', () => ++calls)).toBe(1);
    expect(memo.get('a', () => ++calls)).toBe(1);
    expect(memo.get('b', () => ++calls)).toBe(2);
  });

  test('memos start over when the revision changes, and only then', () => {
    let revision = 1;
    let calls = 0;
    const single = createMemo<number>(() => revision);
    const keyed = createKeyedMemo<string, number>(() => revision);

    expect([single.get(() => ++calls), keyed.get('a', () => ++calls)]).toEqual([1, 2]);
    expect([single.get(() => ++calls), keyed.get('a', () => ++calls)]).toEqual([1, 2]);
    revision = 2;
    expect([single.get(() => ++calls), keyed.get('a', () => ++calls)]).toEqual([3, 4]);
    expect([single.get(() => ++calls), keyed.get('a', () => ++calls)]).toEqual([3, 4]);
  });

  test('a value computed while content changes is not kept', () => {
    let revision = 1;
    let calls = 0;
    const memo = createMemo<number>(() => revision);
    memo.get(() => { revision = 2; return ++calls; });
    expect(memo.get(() => ++calls)).toBe(2);
  });

  test('createRevision goes up with the fingerprint, checking at most once a second', () => {
    let time = 0;
    let content = 'a';
    let checks = 0;
    const revision = createRevision(() => { checks++; return content; }, () => time);

    const first = revision();
    content = 'b';
    time = 999;
    expect(revision()).toBe(first);
    expect(checks).toBe(1);
    time = 1000;
    expect(revision()).toBe(first + 1);
    time = 2000;
    expect(revision()).toBe(first + 1);
    expect(checks).toBe(3);
  });

  test('createProdMemo recomputes on every call outside production', () => {
    const memo = createProdMemo<number>();
    let calls = 0;
    const compute = () => ++calls;

    env.NODE_ENV = 'test';
    expect(memo.get(compute)).toBe(1);
    expect(memo.get(compute)).toBe(2); // dev: recompute (HMR content freshness)

    env.NODE_ENV = 'production';
    expect(memo.get(compute)).toBe(3);
    expect(memo.get(compute)).toBe(3); // prod: cached
  });
});
