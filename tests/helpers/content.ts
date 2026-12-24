import { getAllSeries } from '../../src/lib/content/series';
import type { PostData } from '../../src/lib/content/types';

/** Undo a change once `run` is done, whether it returns, throws or is async. */
function during<T>(run: () => T, undo: () => void): T {
  let result: T;
  try {
    result = run();
  } catch (error) {
    undo();
    throw error;
  }
  if (result instanceof Promise) return result.finally(undo) as T;
  undo();
  return result;
}

/**
 * Change one of the content layer's lists while `run` is going. The lists are
 * memoized, so every reader of `list` sees the change.
 */
export function withPosts<T>(list: PostData[], change: (posts: PostData[]) => PostData[], run: () => T): T {
  const before = [...list];
  list.splice(0, list.length, ...change(before));
  return during(run, () => { list.splice(0, list.length, ...before); });
}

/** Change what getAllSeries says about one series while `run` is going; `undefined` leaves it out. */
export function withSeries<T>(slug: string, locale: string, posts: PostData[] | undefined, run: () => T): T {
  const allSeries = getAllSeries(locale);
  const before = { ...allSeries };
  if (posts) allSeries[slug] = posts;
  else delete allSeries[slug];
  return during(run, () => {
    for (const key of Object.keys(allSeries)) delete allSeries[key];
    Object.assign(allSeries, before); // in the order it had
  });
}

/**
 * Run as a production build sees a site where only this series' index says
 * `draft: true`: getAllSeries leaves it out, and its posts stay published.
 */
export function withDraftSeries<T>(slug: string, locale: string, run: () => T): T {
  return withSeries(slug, locale, undefined, run);
}
