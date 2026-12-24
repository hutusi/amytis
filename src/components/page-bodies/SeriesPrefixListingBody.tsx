import SeriesListing from './SeriesListing';

interface SeriesPrefixListingBodyProps {
  locale: string;
  seriesSlug: string;
  /** URL prefix the listing lives at (custom or auto path), without slashes. */
  prefix: string;
  page: number;
}

/**
 * Shared body for a series listing served at a custom or auto top-level
 * prefix (e.g. `/weeklies`, `/my-series`). Rendered by the `seriesListing`
 * branches of `/[slug]` + `/[slug]/page/[page]` and the locale-prefixed trees.
 * Not in the search index, where it would duplicate `/series/<slug>`.
 */
export default function SeriesPrefixListingBody({ locale, seriesSlug, prefix, page }: SeriesPrefixListingBodyProps) {
  return <SeriesListing locale={locale} seriesSlug={seriesSlug} page={page} basePath={`/${prefix}`} />;
}
