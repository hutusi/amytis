import { contentFingerprint } from './io';

/**
 * Build-time memoization helpers for the content data layer.
 *
 * Static export means these caches only exist to avoid re-reading the
 * content tree within a single build / dev process. Two flavors exist and
 * they are NOT interchangeable:
 *
 * - `createMemo` / `createKeyedMemo`: cache in dev AND prod, keyed by
 *   `getCacheEnvKey()`. For what is too slow to redo on every call in dev:
 *   posts are read many times per request, and rST goes through Python.
 *   Under `next dev` they start over when a file in content/ changes.
 * - `createProdMemo` / `createProdKeyedMemo`: cache in production only; dev
 *   recomputes on every call.
 */

export function getCacheEnvKey(): string {
  return process.env.NODE_ENV === 'production' ? 'production' : 'development';
}

/** Memo key for a slug: locale trees are parallel content sets, so a slug alone is ambiguous. */
export function localeKey(locale: string, slug: string): string {
  return `${locale} ${slug}`;
}

const CHECK_INTERVAL_MS = 1000;

/**
 * A number that goes up whenever the fingerprint changes. The fingerprint is
 * taken at most once per interval, since one request reads the memos hundreds
 * of times.
 */
export function createRevision(fingerprint: () => string, now: () => number = Date.now): () => number {
  let last: string | undefined;
  let checkedAt = -Infinity;
  let revision = 0;
  return () => {
    if (now() - checkedAt >= CHECK_INTERVAL_MS) {
      const next = fingerprint();
      if (next !== last) revision++;
      last = next;
      checkedAt = now(); // after the walk, so a slow one can't run back to back
    }
    return revision;
  };
}

const devRevision = createRevision(contentFingerprint);

/** Only `next dev` outlives an edit. Builds, scripts and tests keep one revision. */
const contentRevision = () => (process.env.NODE_ENV === 'development' ? devRevision() : 0);

/** Env-keyed single-value memo. Caches in dev too, until content/ changes. */
export function createMemo<T>(revision: () => number = contentRevision): { get(compute: () => T): T } {
  const byEnv = new Map<string, T>();
  let seen = 0;
  return {
    get(compute) {
      const current = revision();
      if (current !== seen) {
        byEnv.clear();
        seen = current;
      }
      const key = getCacheEnvKey();
      if (byEnv.has(key)) return byEnv.get(key) as T;
      const value = compute();
      byEnv.set(key, value);
      return value;
    },
  };
}

/** Env-keyed, per-key memo (the `Map<env, Map<K, V>>` pattern). Caches in dev too, until content/ changes. */
export function createKeyedMemo<K, V>(revision: () => number = contentRevision): { get(key: K, compute: () => V): V } {
  const byEnv = new Map<string, Map<K, V>>();
  let seen = 0;
  return {
    get(key, compute) {
      const current = revision();
      if (current !== seen) {
        byEnv.clear();
        seen = current;
      }
      const envKey = getCacheEnvKey();
      let byKey = byEnv.get(envKey);
      if (!byKey) {
        byKey = new Map();
        byEnv.set(envKey, byKey);
      }
      if (byKey.has(key)) return byKey.get(key) as V;
      const value = compute();
      byKey.set(key, value);
      return value;
    },
  };
}

/** Production-only memo: dev recomputes every call so HMR sees fresh content. */
export function createProdMemo<T>(): { get(compute: () => T): T } {
  let cached: T | undefined;
  let hasValue = false;
  return {
    get(compute) {
      if (process.env.NODE_ENV !== 'production') {
        return compute();
      }
      if (!hasValue) {
        cached = compute();
        hasValue = true;
      }
      return cached as T;
    },
  };
}

/** Production-only, per-key memo: dev recomputes every call so HMR sees fresh content. */
export function createProdKeyedMemo<K, V>(): { get(key: K, compute: () => V): V } {
  const cache = new Map<K, V>();
  return {
    get(key, compute) {
      if (process.env.NODE_ENV !== 'production') {
        return compute();
      }
      if (cache.has(key)) return cache.get(key) as V;
      const value = compute();
      cache.set(key, value);
      return value;
    },
  };
}
