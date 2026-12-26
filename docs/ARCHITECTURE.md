# Architecture Overview

Amytis is a static-export-first Next.js 16 App Router project for Markdown/MDX publishing across posts, series, books, flows, and notes, with optional series-scoped rST support for legacy content.

## Core Stack

- Framework: Next.js 16.2.1 + React 19
- Runtime/tooling: Bun
- Styling: Tailwind CSS v4 + CSS variables + `next-themes`
- Content parsing: `gray-matter` + Zod validation in the `src/lib/content/` data layer
- rST rendering: Python `docutils` bridge in `scripts/render-rst.py` plus normalization in `src/lib/rst-renderer.ts`
- Search: Pagefind (`/pagefind/pagefind.js` loaded at runtime)
- Tests: Bun test suites in `src/` and `tests/`

## Content Model

- `content/posts/`: standalone posts (`.md/.mdx`) and folder posts (`index.mdx`)
- `content/series/<slug>/`: series metadata (`index.mdx` / `index.md` / `README.mdx` / `README.md` / `index.rst` / `README.rst`) + series posts in the same format
- `content/books/<slug>/`: book metadata + chapter files
- `content/flows/YYYY/MM/DD.(md|mdx)`: daily flow entries
- `content/notes/`: evergreen notes
- `content/*.mdx`: static pages (about, links, subscribe, privacy, etc.). `draft: true` hides a page from production builds (and the sitemap) like a post; draft pages still claim their slug in collision checks, so dev and prod reserve the same URLs.

## Runtime Data Flow

1. Source files are read from disk by the `src/lib/content/` data layer (all reads funnel through `content/io.ts`).
2. Frontmatter is parsed and validated (invalid frontmatter throws at build time).
3. Draft/future filtering and sorting are applied (based on `site.config.ts`).
4. Route files consume typed helpers (`getAllPosts`, `getBookData`, `getAllFlows`, `getAllNotes`, etc.).
5. `generateStaticParams()` precomputes dynamic routes for static export.
6. Series content format is inferred from the series index file; ambiguous or mixed-format series fail fast during content loading.
7. When `docutils` is available, rST files are rendered to HTML through the Python bridge; if the Python runtime is unavailable, Amytis falls back to the lightweight built-in rST compatibility path.

## Route Map (App Router)

```text
src/app/
  page.tsx                          # Homepage
  page/[page]/page.tsx              # Homepage pagination
  layout.tsx                        # Root layout/providers
  posts/page.tsx                    # Posts index
  posts/page/[page]/page.tsx        # Posts pagination
  posts/[slug]/page.tsx             # Canonical post route
  series/page.tsx                   # Series index
  series/[slug]/page.tsx            # Series detail
  series/[slug]/page/[page]/page.tsx
  books/page.tsx                    # Books index
  books/[slug]/page.tsx             # Book landing
  books/[slug]/[...chapter]/page.tsx # Book chapter (catch-all: nested chapter ids)
  flows/page.tsx                    # Flow index (calendar sidebar + full-content card feed)
  flows/page/[page]/page.tsx        # Flow pagination
  flows/[year]/page.tsx
  flows/[year]/[month]/page.tsx
  flows/[year]/[month]/[day]/page.tsx
  notes/page.tsx                    # Notes index
  notes/page/[page]/page.tsx
  notes/[slug]/page.tsx
  tags/page.tsx
  tags/[tag]/page.tsx
  authors/[author]/page.tsx
  archive/page.tsx
  graph/page.tsx
  feed.xml/route.ts                 # Main curated RSS feed
  feed.atom/route.ts                # Main curated Atom feed
  all.xml/route.ts                  # Firehose RSS feed
  all.atom/route.ts                 # Firehose Atom feed
  posts/feed.xml/route.ts           # Posts-only RSS feed
  posts/feed.atom/route.ts          # Posts-only Atom feed
  flows/feed.xml/route.ts           # Flows-only RSS feed
  flows/feed.atom/route.ts          # Flows-only Atom feed
  og/[...path]/route.tsx            # Generated share cards: /og/<page path>.png
  sitemap.ts
  robots.ts                         # robots.txt — allow all + Sitemap: line
  [slug]/page.tsx                   # Static pages + custom series listing path
  [slug]/page/[page]/page.tsx       # Custom series listing pagination
  [slug]/[postSlug]/page.tsx        # Custom post basePath/series post path
```

## URL Routing Rules

- `next.config.ts` sets `output: "export"` and `trailingSlash: true`.
- Series format is inferred from the index file:
  - Markdown series: `index.md`, `index.mdx`, `README.md`, or `README.mdx`
  - rST series: `index.rst` or `README.rst`
- A series may not mix Markdown and rST content files; ambiguous or mixed layouts are treated as build errors.
- Post URLs use `getPostUrl()` in `src/lib/urls.ts`:
  - Default: `/<posts.basePath>/<post.slug>` (basePath defaults to `posts`)
  - Series auto path: `/<series.slug>/<post.slug>` when `series.autoPaths` is enabled
  - Series override: `/<series.customPaths[seriesSlug]>/<post.slug>`
- Legacy aliases declared in frontmatter `redirectFrom` are emitted as static redirect pages, so old URLs can continue resolving after a rename or path migration. Parsing brings each path into one form (`normalizeRoutePath`: decoded, leading slash, no trailing one), so compare them as they are. Feed readers key items on their id, not on redirects: set `feedId` to the post's old `<guid>` too, or subscribers get the moved post again as a new item (see "Feeds").
- Which series are also listed at a prefix of their own comes from `seriesListingPrefixes(locale)` in `src/lib/route-aliases.ts`, for the route params and the sitemap of every language tree. Such a page lists the same posts as `/series/<slug>` (`getSeriesLandingPosts`), a collection's included.
- `page/[page]` routes get their numbers from `pageNumbers(count, pageSize)` in `src/lib/pagination.ts`. Count the list the page body slices, or the last page is generated as a 404 (`tests/integration/listing-pages.test.ts` opens every one).
- `/posts/<slug>`, `/<prefix>/<slug>` and their translations find their post with `resolvePrefixedPost` in `src/lib/route-aliases.ts`, then render it or return `RedirectPage`. Slugs may repeat between series, so the post whose own URL was asked for comes first; a lookup by slug alone is the last resort.
- A draft series has no pages in production, but its published posts do. Ask `isSeriesListed(slug, locale)` before linking to a series from anything else, and `hasPostsListing(locale)` before linking to the posts list: having data doesn't mean having a page. `tests/integration/advertised-pages.test.ts` checks that every address in the sitemap, language switcher and breadcrumbs is one, also with draft series and series without an index file. `validateSeriesPrefixes(locale)` counts the series those posts name, so a draft one can't take a reserved path.
- Dynamic route params should return raw segment values from `generateStaticParams()` (do not pre-encode values).
- Links should always target concrete paths, not route placeholders such as `/posts/[slug]`.
- When moving series posts off the default posts path, `scripts/add-series-redirects.ts` updates frontmatter `redirectFrom` entries so static redirect pages can be generated.

## Locale Content Trees (i18n)

When `i18n.enabled` is true, content in a non-default locale lives in a tree
mirroring `content/`: `content/zh/posts/foo.md`, `content/zh/series/<s>/…`,
`content/zh/about.mdx`. Language is determined by tree membership alone — no
frontmatter field. The default locale's content stays at the `content/` root
and keeps its unprefixed URLs.

- **URLs**: a locale tree serves the *same URL grammar* under its prefix —
  `content/zh/posts/foo.md` → `/zh/posts/foo/`. `getPostUrl()` reads the
  entity's `locale`, so default-tree URLs (and feed GUIDs / graph node ids)
  are byte-identical to a pre-i18n site.
- **Twins**: files at the same tree-relative path (`treePath`, extension-
  stripped, `/index`–`/README` collapsed) are translations of each other.
  Every language version is **self-canonical** (a cross-language canonical
  would tell Google to drop the translation from the index); twins are
  connected by reciprocal `hreflang` with `x-default` = the unprefixed URL,
  when the default language has a version there.
  `contentSeoUrls()` in `src/lib/locale-routes.ts` is the single owner of
  those rules.
- **Routing**: a sibling `[locale]` segment cannot coexist with `[slug]`
  (Next.js E337), so locale paths ride the existing dynamic tree: `/zh/` →
  `[slug]`, `/zh/<x>/` → `[slug]/[postSlug]`, deeper →
  `[slug]/[postSlug]/[...rest]`. `src/lib/locale-routes.ts` owns the
  dispatcher (`resolveLocalizedPath`) and the params providers, mirroring
  `route-aliases.ts`; generation is **sparse** — a locale page exists iff its
  tree holds the content (`hasLocaleContent` gates home and listings).
- **One definition per page kind**: the unprefixed route and the locale
  catch-all are different files serving the same page, so neither holds the
  page itself. The body comes from `src/components/page-bodies/` and the
  `<head>` from `src/lib/page-metadata.ts` (`postMetadata`, `seriesMetadata`,
  `chapterMetadata`, …), each used by both.
  `tests/integration/metadata-parity.test.ts` checks that the two trees set
  the same fields for every kind. `metadata-helpers-guard.test.ts` checks that
  these routes import it and don't call the builders it is made of.
- **Home**: `/` and `/zh/` both render `page-bodies/HomeBody` with their
  locale, so a locale home has the same `homepage.sections` filled from its
  own tree and linking into it. It drops `recent-flows` (locale trees hold no
  flows); an empty section renders nothing, and a hero chip shows only when
  the section it jumps to is on the page. As on the default home, latest
  posts ignore `posts.excludeFromListing`, which covers `/posts` listings only.
- **Reserved segments**: locale codes (including the default) join
  `getReservedRouteSegments()`; a series/page/alias/basePath named like a
  locale code fails the build.
- **Migration aliases**: content moved into a locale tree declares its old
  unprefixed paths in `redirectFrom`; alias pages are generated at those
  unprefixed paths and redirect into the tree. No alias pages exist *at*
  locale-prefixed paths.
- **Chrome**: the client locale is URL-derived (`LanguageProvider` +
  `useRenderedPathname`); `LanguageSwitch` navigates to the page's twin
  (falling back to the locale home) via the twin manifest
  `getTwinnedPathManifest()` passed through the root layout.
- **Fallback 404**: hosts serve the single `out/404.html` (prerendered at
  `/_not-found`, default locale) for every unknown URL, `/zh/…` included. The
  not-found page stamps `data-rendered-pathname`, and
  `src/hooks/useRenderedPathname.ts` returns that stamp while hydrating, so
  the first client render matches the HTML; React then re-renders in the
  URL's locale. Components that *render* from the pathname (provider,
  Navbar) use the hook; event handlers and effects can keep `usePathname()`.
- **Aggregations**: `/tags`, `/archive`, `/authors`, `/graph` stay global and
  include locale-tree originals (linking to `/zh/…`); feeds serve the default
  tree plus locale-tree originals (twins excluded); search indexes all trees
  with a `lang` field; the sitemap unions the trees with
  `alternates.languages` on twins.
- **Export**: `scripts/fix-locale-html-lang.ts` stamps `<html lang>` per
  locale under `out/<locale>/**` before Pagefind runs, which also splits the
  Pagefind index by language (correct CJK segmentation, no cross-language
  duplicate results). `scripts/copy-assets.ts` mirrors locale-tree assets to
  `public/<locale>/…`.
- **Not mirrored (v1)**: flows locale trees throw at discovery; `/zh/tags`,
  `/zh/archive`, `/zh/authors`, `/zh/graph` and per-locale feeds are
  deferred.
- Nothing hardcodes a locale: with `defaultLocale: 'zh'`, the `content/` root
  is the Chinese tree and English lives in `content/en/` at `/en/…`. Flipping
  the default on an existing site is a full URL migration, not a config
  toggle.

## Key Components

Layout & navigation:

- `Navbar` with `NavDropdown` / `NavAccordion` — the desktop dropdowns and mobile accordions follow the WAI-ARIA disclosure pattern (click-to-toggle with `aria-expanded`/`aria-controls`, Escape restores focus; hover stays as a mouse convenience). `Navbar` builds one list of entries that both draw; `src/hooks/useModalPanel.ts` makes the open mobile menu modal (scroll lock, inert page, Tab cycle, Escape)
- `Footer`, `Hero` (configurable homepage hero) — server components; their language-reactive strings render through the `T` / `TLocale` / `TLabel` client leaves in `src/components/T.tsx`. Use those leaves instead of adding `'use client'` to a presentational component just for translations.
- `LanguageSwitch` (i18n language selector), `ThemeToggle` (light/dark mode)

Content renderers:

- `MarkdownRenderer` — MDX with GFM, KaTeX math, build-time syntax highlighting via Shiki, Mermaid. It holds the plugin list; how each element is drawn is in `markdown-components.tsx`. Raw-HTML iframes render lazily at full width, sized by `rehype-embeds` from their attributes (see `EmbedControls` below and `docs/EMBEDS.md`). `rehype-image-metadata` resolves co-located `<img>` paths against the content's asset base, and `rehype-media-paths` does the same for `<video>`/`<audio>`/`<source>`/`<track>`/`<iframe>` `src` and video `poster`s, so they still work where the content renders away from its folder (the flow stream, series posts on autoPaths/customPaths URLs).
- `CodeBlock` (async server component, calls Shiki) and `CodeBlockToolbar` (client: copy + word-wrap toggle), `Mermaid`
- `CoverImage` — optimized image component with WebP support
- `ImageZoom` / `ImageZoomDialog` — lightbox for content images, mounted once in the root layout. `rehype-zoomable-images` (in `MarkdownRenderer` and the post-sanitize rST pass) marks images `data-zoomable="true"`, except linked ones, Mermaid content, slide-deck slides and raw-HTML images with an inline `style` (badges/icons); one delegated click listener opens the marked image's full-size `src` in a native modal `<dialog>`, whose code loads when the pointer first reaches such an image (`OnDemand`: after a failed download, the next click tries again). It is keyed by the path, since the layout outlives the page: leaving a page closes its image. The top layer puts it above the immersive reader and outside the transformed flow cards; it locks `<html>` scrolling (the reader owns `<body>`'s) and stops key events, so Escape doesn't also exit the reader.

- `SlideDeck` (server) — a `:::slides` deck (`src/lib/remark-slide-deck.ts`): a focusable horizontal scroll-snap track of slide wrappers (`div#slides-<n>`, the deep-link targets) and a caption with the title and talk links. Slides render through the `img` override lazily and without the blur placeholder. It works as a plain scroller without JavaScript. Its controls (buttons, counter, keys, `#slides-<n>` hash sync, neighbour preloading and the fullscreen presenter `<dialog>`) are `SlideDeckRuntime`, a `React.lazy` chunk that the small `SlideDeckControls` gate imports after hydration: client components imported by `MarkdownRenderer` share one chunk per route, so a static import would cost every article page (guarded by `tests/tooling/client-bundle-guard.test.ts`). See `docs/SLIDES.md`.
- `EmbedControls` / `EmbedRuntime` (client) — embedded pages (`docs/EMBEDS.md`). `src/lib/rehype-embeds.ts`, right after `rehype-media-paths`, sorts each iframe into a sizing class (`data-embed-sizing`: a ratio from numeric width + height, a fixed height, 16:9, or `authored` for an inline style, rendered as written) that the `iframe` override applies. An iframe whose `src` is on this site is the author's demo: it becomes a `figure[data-embed]` (the author's figure, or a new one around a bare iframe) with a bordered frame, a print-only note with its absolute URL, and a caption row ending in an "Open in new tab" link (both `data-pagefind-ignore`). A `sandbox`ed iframe gets neither, and stays an iframe in feeds: opened on its own, its page would run at the site's origin without the sandbox. The `figure` override mounts the `EmbedControls` gate in that figure; after hydration it `React.lazy`-loads `EmbedRuntime`, which sends the site theme to every iframe in the figure (`data-theme` on the iframe and on a same-origin demo's `<html>`, plus an `amytis:theme` `postMessage`) and fits `data-autoheight` frames to a same-origin demo's content with a `ResizeObserver` from the demo's own window. Same chunking reason and bundle guard as the slide-deck runtime.
- `WikilinkPreview` / `WikilinkCard` (client) — a resolved wiki link and the card it shows on hover or keyboard focus. `remark-wikilinks` writes the card's text on the link as `data-preview-*` (type in the page's language, title, excerpt from the slug registry), only when `MarkdownRenderer` passes `previewLabel`: feeds don't. The `a` override in `markdown-components.tsx` turns the attributes into props, so nothing is fetched for a preview. The card's code loads on first use, through `OnDemand` as well. It is portalled to `<body>`, since the article clips what sticks out, or into the immersive reader's overlay, which has its own theme. It stops Escape so that the reader stays open. In a small window it takes the side of the link with more room and drops lines of the excerpt, then of the title, until it fits.

Shared pieces:

- `ui/icons.tsx` — icons drawn in more than one place (chevrons, shuffle, fullscreen). An icon used once stays inline.
- `AuthorLinks` — the "Written by …" line under a series or book title.

Post & series surfaces:

- `resolveSeriesScope()` in `src/lib/collections.ts` — which series or collection the reader is in (`?collection=<slug>` can switch it), with its posts, the position in it, the previous and next post, and links in the page's language. `PostSidebar`, `SeriesList`, `ImmersiveSeriesSidebar` and `PostNavigation` all take these from it.
- `page-bodies/SeriesListing` — one page of a series or collection. `SeriesLandingBody` (`/series/<slug>`) and `SeriesPrefixListingBody` (`/<prefix>`) render it and state only what each adds: the landing page's first page has the start-reading buttons and is the one in the search index.
- `RenderPostPage` — shared body for the two canonical-post routes (`/posts/[slug]` and prefixed `[slug]/[postSlug]`): owns the JSON-LD script, the simple-layout branch, and the related/adjacent/backlinks assembly. Its metadata is `postMetadata` in `src/lib/page-metadata.ts`, built on the generic `buildArticleMetadata` in `src/lib/metadata.ts`.
- `IntentLink` (client) — `next/link` that prefetches on hover, focus or touch instead of on scroll. For cards, list rows, tag chips, the desktop menu, the footer (through `LocaleLink`, whose `as={Link}` is for a page's own buttons, like those of the 404 page) and the home page's "All …" links. Breadcrumbs, previous/next, pagination, main buttons and the open phone menu keep `Link`.
- `Breadcrumbs` (server) — the trail above a post or book chapter, built by `src/lib/breadcrumbs.ts`: Series › series › post for a series post (when the `series` feature is on), else Posts › post; Books › book › part or each enclosing section (plain text, no pages) › chapter. Localized hrefs and labels; the current page is last, `aria-current` and truncated. The same items feed a `BreadcrumbList` node in the page's JSON-LD `@graph` (`buildPostJsonLd` / `buildBookChapterJsonLd`), minus the steps without a page, which Google requires to have a URL. Rendered outside the indexed header and the immersive overlay; `layout: simple` posts and static pages get none. Notes and flow days use the same component: where their trail sits in a `hidden lg:block` sidebar (`NoteSidebar`, `FlowCalendarSidebar`), an `lg:hidden` copy above the article covers phones.
- `PostLayout` / `SimpleLayout` — post page layouts with TOC, series sidebar, external links, comments
- `PostList` — card-based post listing with thumbnails, metadata, excerpts, tags
- `PostCard`, `PostSidebar`, `RelatedPosts`, `ShareBar`
- `SeriesCatalog` — timeline-style listing with numbered entries and progress indicator
- `ImmersiveSeriesSidebar` — the series' posts in the immersive reader's sidebar
- `SeriesList` — mobile-optimized series navigation matching sidebar design
- `TocPanel` (sticky desktop TOC with active-heading tracking, inside `PostSidebar`) and `MobileToc` (server-rendered `<details>` below `lg`)
- `BackToTop` — floating button on every page, mounted in the root layout: appears past two screens of scrolling, scrolls up (instant under reduced motion) and moves focus to `#main-content`; hidden in the immersive reader and in print
- `HorizontalScroll` — scrollable container with navigation arrows for featured content

Notes & flows:

- `NoteSidebar`, `TagContentTabs`
- `Connections` (server) — the small graph of a note's neighbours, in `NoteSidebar` and, below `lg`, after the note. Data from `getConnections`; `layoutConnections` gives each label its own space, so neither a long title nor many links can overlap. Static SVG and links, no d3. The dots' colours (`NODE_COLORS` in `ui-classes.ts`) are the knowledge graph's.
- `FlowCalendarSidebar` — calendar sidebar with date navigation, browse panel, clickable tag filters
- `FlowTimelineEntry` — individual flow entry in timeline list
- `FlowStream` — month-grouped full-content card feed on the flow index (server)
- `FlowIndexClient` — client wrapper for the flow index and year/month archives; tag filtering swaps the server-rendered card feed for a compact filtered timeline

Search & discovery:

- `Search` — full-text search modal (Cmd/Ctrl+K, `/`): the trigger, shortcuts, dialog frame, input, focus trap/restore and Escape. It is in the navbar on every page, so the rest loads on first use: `SearchPanel` (a `React.lazy` chunk, fetched early when the trigger is hovered, focused or touched) holds the type tabs, recent searches and tips, the results listbox (`SearchResults`) and the `usePagefind` hook (Pagefind loader, debounce, per-type counts, active tab). The input stays in `Search` so a tap focuses it inside the gesture (mobile keyboards open) and the same element survives the panel's arrival; the panel takes over its arrow/Enter keys through a ref and reports its combobox ARIA back. `tests/tooling/client-bundle-guard.test.ts` keeps `Search` and `Navbar` from importing the panel's modules statically.
- `Pagination`, `KnowledgeGraph` (loaded via `KnowledgeGraphLazy` — `next/dynamic` with `ssr: false` keeps d3 out of the `/graph` initial chunk; reduced-motion and mobile users get the searchable list view)

Integrations:

- `Comments` — Giscus or Disqus (theme-aware)
- `Analytics` (server) — Umami, Plausible, or Google Analytics, as plain `<script async>` tags: `next/script` would add its loader to every page
- `BrowserDetectionBanner` — checks the browser on every page and loads `OutdatedBrowserNotice` only for one that is too old

## Data Layer (`src/lib/content/`)

One module per concern; the dependency direction is acyclic and enforced by `src/lib/content/dependency-graph.test.ts`:

```text
types → io/cache → series-metadata → parse → posts → series → {related, discovery}
                                          ↘ books / flows / notes (leaf domains)
```

- `types.ts` — `PostData`, `Heading`, `CollectionContext`, … Zero runtime imports, so client components can type-import without dragging `fs` into the bundle. Also `ClientSafe<T>`, the prop type for client components that render content records: everything such a component receives is serialized into the page, so a full post would ship its whole source. `ClientSafe` makes that a type error; project first with `toPostListItems`, `toNoteListItems`, `toFlowIndexItems` or `toPostNavItems`.
- `io.ts` — content directory constants, filename conventions, and `readUtf8File` (the ONLY `fs.readFileSync` in the layer; carries the `turbopackIgnore` annotation, enforced by a guard test in `io.test.ts`).
- `cache.ts` — `createMemo` / `createKeyedMemo` (env-keyed, cache in dev too; under `next dev` they start over when a file in `content/` changes, checked at most once a second) and `createProdMemo` (prod-only; dev recomputes on every call). The two flavors are deliberate — do not merge them.
- `series-metadata.ts` — series index discovery (`resolveSeriesIndexInfo`, `getSeriesContentEntries` with the mixed-format/duplicate-slug throws) plus `getSeriesTitle` / `getSeriesAuthors`, read directly from index files. This is what keeps parse↔series acyclic: nothing here imports `parse.ts`.
- `schema.ts` — shared frontmatter fields (`dateField`, `draftField`, `tagsField`) and `invalidFrontmatterError` (all invalid-frontmatter throws embed the Zod field details in the Error message, not just stdout).
- `cover-image.ts` — `normalizeCoverImage`, the single relative-cover-image → public-path normalization used by `parse.ts` and `books.ts` (leaf module, keeps the graph acyclic).
- `parse.ts` — `PostSchema` and the Markdown/rST file parsers, including the Python-renderer availability singleton and its test hooks (they must stay co-located).
- `posts.ts` — `getAllPosts`, `getListingPosts`, `getPostBySlug`, pages (`getAllPages`, `getPageBySlug` with locale variants), `getFeaturedPosts`, `getPostsByTag`.
- `authors.ts` — `getAuthorSlug`, `getAllAuthors`, `getPostsByAuthor`, `resolveAuthorParam`.
- `series.ts` — `getSeriesData`, `getSeriesPosts`, `getAllSeries`, `getFeaturedSeries`, `getSeriesLatestPostDate`, `resolveSeriesAuthors`, and the collection queries (`getSeriesLandingPosts`, `getCollectionPosts`, `getCollectionsForPost`). Collections live here, not in their own module: a collection IS a series folder (`type: collection`), and splitting them would create an import cycle.
- `books.ts` / `flows.ts` / `notes.ts` — self-contained leaf domains (schema + discovery + queries each).
- `related.ts` — `getRelatedPosts`, `getAdjacentPosts` (series-aware adjacency).
- `discovery.ts` — cross-content aggregates: `getAllTags`, `buildSlugRegistry` (wikilink targets, with the title and excerpt their preview shows), `getBacklinks`, `getConnections` (both directions of the same index). Which `[[links]]` a document contains is decided by `findWikilinks` in `src/lib/wikilinks.ts`, shared with the knowledge graph. It runs `MarkdownRenderer`'s remark plugins, so add a new one to both; `wikilinks.test.tsx` compares it with the rendered page. Backlink quotes are cut from the text it returns, not from the Markdown source; given the slug registry, it labels each link as the page does (`wikilinkLabel`).
- Text metrics: `src/lib/text-metrics.ts` owns reading-time, word-count, excerpt, and heading extraction for **all** formats. The Markdown pipeline, the JS rST fallback (`rst.ts`), and the Python rST renderer (`rst-renderer.ts`, via the `…FromText` plain-text variants) share its tokenizer and pacing constants, so the metrics can never disagree across pipelines.

## Feeds

All eight feed routes are thin wrappers over `src/lib/feed-utils.ts` (`generateRssFeed` / `generateAtomFeed` / `getFeedItems`). With `feed.content: 'full'`:

- Markdown/MDX items render through `src/lib/markdown-to-html.ts` — the same author-facing syntax set as `MarkdownRenderer` (GFM, GitHub alerts, VuePress containers, code groups, wikilinks, math) as a plain HTML string. Feed-specific choices: synthetic `<github-alert>`/`<code-group>` elements are rewritten to titled blockquotes / labeled `<pre>` blocks, a `<slide-deck>` becomes its first slide linked to `#slides-1` on the page with a caption of the title, a "View all N slides" link and the PDF/video links (in the item's locale), a local iframe demo becomes an "Open the interactive demo" link to it (`rehype-embeds` in feed mode, after the URLs are absolute) while external iframes stay, KaTeX emits MathML-only output (readers never load the KaTeX stylesheet), and Shiki / heading ids / `rehype-image-metadata` are deliberately skipped (page-only concerns). Mermaid fences likewise stay plain `<pre><code class="language-mermaid">` blocks — feed readers run no JS. What both must do alike (KaTeX strictness, VuePress normalization, embed labels) is in `src/lib/markdown-options.ts`; the plugin lists are separate, so if `MarkdownRenderer` gains a syntax plugin, add it here too — `tests/integration/feed-utils.test.ts` asserts the known syntaxes don't leak as literal text.
- rST items embed their docutils `renderedHtml`, sanitized by the same shared allowlist the on-page renderer uses (`src/lib/rst-sanitize.ts`); when docutils didn't run, the item falls back to the plain-text excerpt rather than mis-parsing rST source as Markdown.
- Sorting and the `maxItems` cut happen before content rendering, so only surviving items pay the render cost. URLs are absolutized on the HAST by `src/lib/rehype-absolute-urls.ts` (never by regex over serialized HTML, which would rewrite code samples): `<img src>`, `<video poster>` and media `src` (`<video>`, `<audio>`, `<source>`, `<track>`, `<iframe>`) resolve through `resolveContentImagePath` (`src/lib/image-utils.ts`) against the entry's asset base — the same resolver `rehype-image-metadata` and `rehype-media-paths` use on the page, so co-located files of series posts on autoPaths/customPaths URLs point at `/posts/<slug>/…` in both places; the CDN prefix applies to images and posters only — and every other URL resolves against the item's page URL.

**Item ids are permanent.** An item's RSS `<guid isPermaLink="true">` and Atom `<id>` are its canonical trailing-slash page URL (`withTrailingSlash(baseUrl + getPostUrl(post))`, or `getFlowUrl` for flows), the URL the export actually serves. Readers keep every id they have seen and show an unknown one as a new item, so changing the id's *form* (dropping the slash, another host or scheme) makes every reader show every item again. That happened once, in v2.0.0, when bare `/slug` ids became `/slug/`. `tests/integration/feed-utils.test.ts` ("feed item ids are permanent") and `feed-routes.test.ts` pin the form with literal URLs across all eight routes, locale-tree originals, flows, `posts.basePath` and `series.customPaths`.

A post that moves (slug rename, into a series, a locale tree, a new `basePath` or domain) gets a new URL and so a new id. Its optional `feedId` frontmatter (`:FeedId:` in rST) keeps the old one, used verbatim so an old `<guid>` copied from the feed matches exactly, pre-2.0 bare URLs included. It is an **opaque id**, deliberately not validated against the IRI grammar (RFC 3987): readers only compare ids as strings, so what matters is that it is written exactly as given, XML-escaped in every format and never normalized (`tests/integration/feed-routes.test.ts` round-trips one full of XML-special characters through all routes). `src/lib/feed-id.ts`, shared by the Zod schema and the rST docinfo parser, checks only that it starts with a URI scheme (old `<guid>`s are absolute, and a site-relative `/posts/old/` is rejected) and has no whitespace or control characters, which are invisible in the source and partly stripped from the XML, so readers would get a different id than the one written. `FeedItem.url` stays the page (`<link>`), `FeedItem.id` carries the override (`<guid isPermaLink="false">`, Atom `<id>`). Flows are date-keyed and take no override. `assertUniqueFeedIds` throws at build time when two items would share an id (a repeated `feedId`, or one matching another page's URL), since a reader would silently drop one of them.

## Share Cards

With `generateOgImages: true`, every post, note and book chapter without a cover image of its own gets a 1200×630 PNG share card at build time: the site logo and name, the series / book / "Notes" label, the title in Libre Baskerville (Noto Serif SC for Chinese), the date and authors, in the light palette of `themeColor`. A chapter whose book has a cover keeps sharing that cover.

- `src/lib/og-images.ts` decides and enumerates. `getsOgCard(kind, coverImage)` is the one rule (feature on, the kind's feature enabled, no own cover; `text:` covers count as none). `getOgCards()` applies it over the same readers the page routes use, in every locale tree, keyed by image path; two cards claiming one path throw.
- Pages pick their image with `getShareImage({ kind, pagePath, coverImage })`: the cover, else the card, else `siteConfig.ogImage`. It decides by the same rule without enumerating, since outside production enumeration re-reads all content. All seven post / note / chapter `generateMetadata` sites use it, and the post and chapter JSON-LD `image` follows it, so og:image, twitter:image and JSON-LD agree. A cover or card gets `summary_large_image`; a note with no card still shares no image. Series and book landing pages, which never get a card, use `getCoverShareImage(coverImage)`: the cover, else `siteConfig.ogImage`. `tests/integration/og-images.test.ts` holds rule and enumeration equal, so no page names a card the build didn't write.
- A local cover is shared from `images.cdnBaseUrl` when one is set, as `CoverImage` renders it: `resolveImageUrl` (`src/lib/json-ld.ts`) takes the CDN base as a required argument, so no share tag or JSON-LD node can point at a site path the CDN-hosted image was never deployed to (a 404 there leaves the social preview with no picture). Generated cards and `siteConfig.ogImage` are site files and stay on the site.
- A share image declares its real size, or none: Facebook and LinkedIn lay out the preview from `og:image:width`/`height`, so a wrong size crops or stretches it. A card is 1200×630. A cover or `siteConfig.ogImage` is measured from its file in `public/` by `measurePublicImage` (`src/lib/public-image-size.ts`, which `rehype-image-metadata` shares), by site path even when it is shared from the CDN. It reports the size the image displays at: EXIF orientations 5–8 swap width and height, as browsers and the optimizer's variants show the photo upright. An image served from the site is measured past a `?v=2` cache-buster; one served from the CDN is not, since there a query can resize it. A cover with no local file (CDN-only, external) declares no size; the build never fetches images. `ogImageEntry` (`src/lib/metadata.ts`) builds every `openGraph.images` entry, so no route hard-codes a size.
- Image paths mirror the page path: `/posts/hello/` → `/og/posts/hello.png`, `/zh/notes/x/` → `/og/zh/notes/x.png`, nested chapter ids carry over. `og` is a reserved top-level segment.
- `src/app/og/[...path]/route.tsx` is a static route handler (`force-static`, `dynamicParams = false`) that renders each card with `next/og`'s `ImageResponse` from `src/lib/og-card.tsx`. With no cards it emits one `_.png` placeholder, as output-export routes need a param.
- Fonts live in `src/fonts/og/` and are built by `scripts/build-og-fonts.py`: Satori reads only ttf/otf/woff, so the site's woff2 fonts are re-saved as TrueType, and Noto Serif SC Bold is cut to the CJK Unified Ideographs block (U+4E00–U+9FFF, 20,992 hanzi: GB2312's common ones and rarer ones such as 昇) plus CJK punctuation and any title character beyond them (6.9MB). `next/og` fetches any glyph its fonts lack from Google Fonts during the build — fine online, boxes offline or where Google is blocked — so rerun the script after adding titles with characters beyond the block (Extension A/B hanzi, kana). GB2312 alone (2.1MB) proved too narrow: a single uncommon name or product character stalled offline builds. `tests/integration/og-images.test.ts` renders every current title and kicker with `fetch` stubbed and fails if one would download a font.
- The route's `generateStaticParams` checks every card it renders (`getRenderedOgCards()`: the cards, or the placeholder when there are none) against the fonts' `cmap` tables, read by `src/lib/font-cmap.ts`. The text checked is the site name, host, label, title, date and authors, NFC-normalized as the card draws them. Without that, a decomposed accent (e + U+0301) would send `next/og` to Google Fonts. It judges whole graphemes, as Satori does. Satori takes the first family in the line's stack, then the other loaded families, that has the grapheme's first code point, and that family must have every code point in it. So `❤️` counts (the fonts have the heart, not the variation selector), and so does `q́` in a sans line (Inter has the q but no combining marks); the warning says a font rebuild can't fix the latter. Only a tab and a newline are skipped, as in Satori: any other space (U+1680, a form feed) needs a glyph too. `warnMissingOgGlyphs` in `src/lib/og-card.tsx` prints up to two `[og]` warnings, deduped per grapheme, each naming the graphemes and the cards that use them:
  - **Characters**: `next/og` fetches a font from Google Fonts and draws a box when that fails.
  - **Emoji** (Satori's own emoji test, copied as `isOgEmoji`): fetched as images from `cdn.jsdelivr.net`, outside `next/og`'s error handling, so offline the render rejects and the export fails.

  Both warn instead of throwing, like an unknown Shiki language: online builds draw everything fine. Without the warnings, an offline build only logged a `fonts.googleapis.com` connect timeout or failed on a jsDelivr fetch. `tests/tooling/og-card.test.ts` renders sample cards with `fetch` recorded and holds the check to what `next/og` actually downloads. The integration test holds every real card to no missing glyphs.
- `scripts/build-og-fonts.py` takes its extra characters from `bun scripts/og-card-chars.ts`. That prints `ogCardText()` over every card outside production (drafts included, so they're bundled before they publish) plus the placeholder. So rerunning it bundles whatever the warning reported that Noto Serif SC has. It reads the helper's output as UTF-8 whatever the machine's locale.
- Cost: about 13ms per card once the renderer is warm (~200 cards here). In `bun dev`, a card renders on demand at its `/og/…png` URL.

## Heading IDs and the TOC

Heading ids have a single source: `slugHeadingNodes` in `src/lib/text-metrics.ts` slugs every Markdown heading in document order (all depths through one GitHub slugger, wikilink syntax reduced to its display text). `getHeadings` builds the TOC from it at content-load time, and the `remarkHeadingIds` plugin — the first transformer in `MarkdownRenderer` — stamps the same ids onto the rendered headings, so TOC links match page ids by construction, whether or not a surface resolves wikilinks. Slide-deck slide ids (`slides-1`, …) are assigned in the remark phase too: `remark-slide-deck` runs after `remarkHeadingIds` and fails the build when a slide id collides with a heading id; `rehype-slide-deck-ids` does the same for ids written in raw HTML, right after `rehype-raw` parses them. Headings that arrive as raw HTML get ids from `src/lib/rehype-heading-ids.ts`, which collects every id already in the document first, so a raw `<h2>Setup</h2>` next to `## Setup` becomes `setup-1` instead of a duplicate. `tests/integration/reading-time-headings.test.ts` asserts every post's TOC ids exist in its rendered body.

Heading anchors: `src/lib/rehype-heading-anchors.ts` runs last in `MarkdownRenderer` and appends an empty `<a class="heading-anchor" href="#id" aria-label=…>` to every h2–h4 (docutils rST headings borrow their `<section>`'s id). CSS draws the `#` with `::before`, so it stays out of copied text and the Pagefind index; it shows on hover/focus, faintly on touch screens. Skipped: the hidden GFM footnotes heading, headings in links or `<summary>`, the flow stream (`headingAnchors={false}`, many documents on one page) and feeds.

## Code Block Highlighting

- Highlighter: **Shiki** (build-time, dual `github-light` / `github-dark` theme via CSS variables). See `docs/CODE-BLOCKS.md` for author-facing fence/directive metadata.
- Singleton lives at `src/lib/shiki.ts` (`getHighlighter()`, cached on `globalThis` for HMR). It exposes `highlightToHast(code, language, opts)` and `parseFenceMeta(meta)`.
- Transformers: `transformerMetaHighlight` from `@shikijs/transformers` plus three custom transformers in `src/lib/shiki.ts` for the line-numbers data attribute, the title data attribute, and raw-`diff` line backgrounds.
- MDX/Markdown path: `MarkdownRenderer.tsx` → `rehype-fence-meta` (copies `node.data.meta` to a real `data-meta` HTML attribute so it survives `react-markdown`'s prop filtering and the `rehypeRaw` round-trip) → `CodeBlock` (async server component) → Shiki → inline HTML. Mermaid blocks are short-circuited before `CodeBlock` is reached.
- rST path: `scripts/render-rst.py` rewrites every `literal_block` into a `<pre data-amytis-code …>` marker carrying option attributes (`data-language`, `data-line-numbers`, `data-highlight-lines`, `data-title`); `src/lib/shiki-rst.ts` walks the rendered HTML inside `RstRenderer` (async server component) and replaces each marker with Shiki output. The fallback rST parser routes through `rstToMarkdown` and lands in the MDX path — single highlighter, single source of truth.
- Cache: `RST_RENDERER_DISK_CACHE_VERSION` in `src/lib/rst-renderer.ts` must be bumped whenever the docutils output shape or Shiki theme changes, otherwise stale cached entries in `.cache/rst-renderer/` keep rendering with the old markup.

## Theme and Print

- Theme tokens are CSS custom properties: `:root` (light), `.dark` (next-themes puts the class on `<html>`) and `[data-palette=…]` accents, mapped to Tailwind colors in `@theme inline`. The `dark:` variant is a custom variant keyed off the same `.dark` class (Tailwind's default would follow the OS instead and split from the tokens), excluding the immersive reader's light and sepia subtrees.
- **Print is always light.** Every dark-only rule (tokens, palette variants, Shiki colors and line tints, card and alert overrides, the dark reading theme) and the `dark:` variant itself sit inside `@media screen`, so paper gets the light values with no duplicated tokens. `tests/tooling/print-css.test.ts` scans the stylesheet and fails on a dark rule outside `@media screen`.
- The `@media print` block at the end of `globals.css` forces `color-scheme: light` (next-themes writes `dark` inline), releases the inline scroll locks of the immersive reader and the lightbox, hides the navbar/footer/progress hooks, prints code with its light theme and wrapped lines, and appends the address after external links marked `data-print-url="true"` (`src/lib/print-urls.ts`, in `MarkdownRenderer` and the post-sanitize rST pass; not autolinks, image-only links or internal links). Other chrome carries `print:hidden` on its root (`tests/tooling/print-chrome.test.ts` lists it), the sidebar grids `print:block`, and the immersive overlay `print:static`/`print:block` so it flows onto pages.
- Known limits: Mermaid SVGs keep the on-screen theme's colors, code groups print only the active tab, closed `<details>` stay closed, and backgrounds print only if the reader enables them.

## rST Notes

- Full-fidelity rST rendering depends on a Python environment with `docutils` (and ideally `pygments`) available.
- `src/lib/rst-renderer.ts` uses `AMYTIS_RST_PYTHON` when set; otherwise it falls back to `python3`.
- Docinfo metadata normalization is shared: both the Python renderer and the JS fallback parser route every `:Field:` through `src/lib/rst-metadata.ts` (one field switch, one set of validators, one `RstParseError`), so the two paths cannot drift on metadata. Heading extraction still differs (docutils AST vs regex over the Markdown conversion) — pinned by `tests/integration/rst-parity.test.ts`.
- Page-only additions to docutils HTML (heading anchors) run in `src/lib/rst-enhance.ts`, AFTER `sanitizeRenderedRstHtml`: they only add attributes whose values we control, and the sanitizer's allowlist is shared with the feeds, so it is never widened for them. `RstRenderer` takes a `locale` prop for their labels and passes it to its Markdown fallback.
- Top-of-document docinfo is parsed into Amytis metadata, but it is stripped from rendered article HTML so blog-style posts do not show duplicate author/version blocks above the content.
- Supported legacy roles are normalized or degraded intentionally:
  - `:doc:` resolves to local site URLs when the target exists in the imported content tree
  - `:ref:` / `:numref:` prefer local anchors
  - unresolved legacy roles degrade to readable inline HTML instead of docutils system-message blocks

## Build Pipeline

1. `bun scripts/copy-assets.ts`: copy co-located media into `public/` (and fail on missing site assets: `ogImage`, logo, favicon)
2. `bun run build:graph`: generate graph data
3. `next build`: static export to `out/`
4. Production only (`bun run build`): `next-image-export-optimizer`
5. `bun scripts/fix-locale-html-lang.ts`: stamp `<html lang>` under `out/<locale>/` (must precede Pagefind, which splits its index by it)
6. `bun scripts/check-links.ts --site out`: link check over the export (see below)
7. Pagefind indexing (`scripts/build-pagefind.ts`):
   - Production: writes `out/pagefind`
   - Dev build: `--output-path public/pagefind`, so `bun dev` can search
   - Scope: only regions marked `data-pagefind-body` are indexed — the header and body of posts, static pages, notes, flow days, book chapters, and the book / series landing (page 1) headers. Pages with no marked region (home, listings, tags, archive, pagination, redirect stubs) are deliberately absent from search, and site chrome (navbar, footer, sidebars, related posts) never leaks into excerpts. Each surface's `<h1>` carries `data-pagefind-meta="title"`; dates come from `<time dateTime data-pagefind-meta="date[datetime]">`. Each surface also tags its pages with exactly one `data-pagefind-filter="type:Post|Flow|Book|Note"` (static pages and series landings count as Post). The search modal's tabs take their counts from Pagefind's per-filter counts and search within a type, so a query loads fragments only for the 8 hits shown, however many match. `tests/tooling/pagefind-surfaces.test.ts` lists the surfaces and their types.

**Link check.** `scripts/check-links.ts` parses every exported page and reports internal links whose target wasn't exported, missing local images (`og:image` and `twitter:image` on the site's own host included: a broken one leaves social previews without a picture, and nothing on the page shows it; an image URL that resolves to a page, such as `/posts/x/` or `#`, counts as missing), broken wikilinks (the `wikilink--broken` spans `remark-wikilinks` renders), `#anchors` missing on their target page, and links that land on a `redirectFrom` stub (an extra hop). It checks the export rather than the sources, so every format and link source is covered after basePath, customPaths, locale prefixes and trailing slashes are applied. Relative URLs resolve as a browser resolves them: against the page's first `<base href>` when it has one (`documentBase`), else the page's own URL. That includes an empty or bare `#` href, which is checked only when a base moves it off its own page; a base on another host or scheme (`ftp:` too) leaves relative URLs unchecked.
- Relative hrefs resolve against the page URL; absolute URLs on `siteConfig.baseUrl`'s host count as internal; other hosts, `mailto:` and the like are skipped (external URLs aren't checked).
- A `nextImageExportOptimizer` variant counts as present when its original image exists, since `build:dev` generates no variants. A path missing from the exact-case file list is retried on disk, because macOS folds routes that differ only in case (`/authors/amytis/` vs `/authors/Amytis/`) into one directory. When that fold lets a redirect stub overwrite the real page, the stub redirects to itself; a link to such a page is reported as broken, not as an alias hop. (The author route used to cause this with legacy name URLs like `/authors/Amytis/`; `getAuthorRouteParams` now leaves out names that differ from a slug only by case.)
- `siteConfig.linkCheck`: `'warn'` (default) prints the report; `'error'` fails the build on broken links and missing images (wikilinks, anchors and alias hops only warn: a red link can be a deliberate placeholder); `'off'` skips it. Findings name the content file when the data layer can map the page. `bun run check-links [--all] [--mode …]` re-runs it on an existing `out/`.

## Content Frontmatter

Validated by Zod in `src/lib/content/` (PostSchema in `parse.ts`; book/flow/note schemas in their domain modules) — invalid frontmatter throws at build time.

**Dates** normalize to `YYYY-MM-DD` via `dateField` (`content/schema.ts`). A quoted string that starts with a calendar date — `"2026-01-01"`, `"2026-1-1"`, `"2026-01-01 08:00"`, `"2026-01-01T08:00:00+08:00"` — keeps the day as written, independent of the build machine's timezone; a non-existent day (`"2026-02-30"`) or a malformed time after the date fails the build. Unquoted YAML timestamps arrive as UTC instants and keep their UTC day, so quote any datetime that carries a non-UTC offset.

### Posts

```yaml
---
title: "Post Title"
subtitle: "Optional subtitle line"  # Rendered below the title in italic
date: "2026-01-01"
excerpt: "Optional summary (auto-generated if omitted)"
category: "Category Name"          # Default "Uncategorized", which shows no label
tags: ["tag1", "tag2"]
authors: ["Author Name"]
series: "series-slug"             # Link to a series
draft: true                       # Hidden in production
featured: true                    # Show in featured section
pinned: true                      # Always shown in featured section; hero = most recent pinned
coverImage: "./images/cover.jpg"  # Local path, external URL, or text placeholder
latex: true                       # Enable KaTeX math
toc: false                        # Hide table of contents
layout: "simple"                  # Use simple layout (default: "post")
externalLinks:                    # Links to external discussions
  - name: "Hacker News"
    url: "https://news.ycombinator.com/item?id=12345"
  - name: "V2EX"
    url: "https://v2ex.com/t/123456"
redirectFrom:                     # Old URLs to redirect to this post (prefix changes only)
  - /posts/my-old-slug
  - /old-series/my-old-slug
feedId: "https://example.com/posts/my-old-slug/"  # Keep the old feed id after a move (copy the old <guid>)
---
```

### Series (`content/series/[slug]/index.mdx`)

```yaml
---
title: "Series Title"
excerpt: "Series description"
date: "2026-01-01"
coverImage: "./images/cover.jpg"
featured: true               # Show in featured series
draft: true                  # Hidden in production (default: false)
sort: "date-asc"             # 'date-asc' | 'date-desc' | 'manual'
posts: ["post-1", "post-2"]  # Manual post ordering (optional)
---
```

### Books (`content/books/[slug]/index.mdx`)

A book's `chapters:` array accepts three item shapes (mix freely):

```yaml
---
title: "Book Title"
excerpt: "Book description"
date: "2026-01-01"
coverImage: "text:DG"             # Image path or text placeholder
featured: true
draft: false
authors: ["Author Name"]
chapters:
  # 1. Bare chapter ref — top-level chapter with no grouping
  - title: "Standalone Chapter"
    id: "standalone"

  # 2. Legacy "part" — single-level grouping
  - part: "Part I: Getting Started"
    chapters:
      - title: "Chapter Title"
        id: "chapter-file"        # Maps to chapter-file.mdx or chapter-file/index.mdx

  # 3. "section" — recursive grouping with arbitrary nesting depth (≥ 2 layers)
  - section: "机器学习数学基础"
    collapsible: true             # Optional. false: always open in the sidebar, with no button
    items:
      - section: "线性代数"
        items:
          - title: "引言：机器学习的语言"
            id: "maths/linear/introduction"   # Slash-separated id → nested folder on disk
          - title: "向量基础"
            id: "maths/linear/vectors"
      - section: "微积分"
        items:
          - title: "引言：变化与累积"
            id: "maths/calculus/introduction"
---
```

Chapter `id` values may contain `/` to map to nested folders. For id `maths/linear/introduction`,
the loader resolves to the first existing file under `<bookDir>/maths/linear/introduction.{md,mdx}`
or `<bookDir>/maths/linear/introduction/index.{md,mdx}`. Path traversal (`..`) is rejected.

Per the strict-build invariant, `getBookData` throws if any chapter id in the TOC has no
matching file on disk — silent skips are not allowed.

#### Book-level `latex: true`

Book frontmatter accepts an optional `latex: true` flag that enables KaTeX rendering for
every chapter in the book without having to annotate each chapter file. Chapter-level
`latex: true` still works and takes precedence. Math-heavy books (e.g. ML textbooks) should
set the book-level flag rather than copy it onto every chapter.

#### Book-level `showChapterExcerpt`

Book frontmatter accepts an optional `showChapterExcerpt` flag (default `false`)
controlling whether the chapter-page header renders the chapter's `excerpt` underneath
the title. The default suppresses it because the common case is a chapter that opens
with its own lede paragraph, and an excerpt line above it just duplicates that text.
Set it to `true` on books where the excerpt is a distinct subtitle the author actually
wants the reader to see. The excerpt is still used in metadata (OpenGraph, JSON-LD,
search) regardless of this flag.

#### Book-specific markdown extensions

When `MarkdownRenderer` renders a book chapter (i.e. `bookContext` prop is set, which
happens automatically inside `BookLayout`), two extra plugins fire:

- **`remark-vuepress-containers`** — converts VuePress fenced containers
  (`:::note`, `:::tip`, `:::important`, `:::warning`, `:::danger`, `:::info`) into the
  same `<github-alert>` hast element that `remark-github-alerts` produces. Custom titles
  (`:::tip 智慧的疆界`) are preserved via `data-alert-title`. A small string-level
  preprocessor (`normalizeVuepressContainerSyntax`) normalizes `::: name [label]` →
  `:::name[label]` so `remark-directive` (which only parses the space-less form) sees the
  containers.
- **`remark-book-chapter-links`** — rewrites relative `.md` / `.mdx` links to other
  chapters into canonical `/books/<slug>/<chapter-id>[#fragment]` URLs. Resolution uses
  the chapter's `sourcePath` (exposed by `getBookChapter`). Broken links (target chapter
  id not in the TOC, or target outside the book directory) throw at build time.

Mermaid diagrams in book chapters already work via the existing `Mermaid` component (any
\`\`\`mermaid fenced block, with or without a `compact` modifier after the language tag).

#### Immersive reading mode

Book chapters AND series posts support an "immersive reading" mode: a
fullscreen overlay with a top bar, a content-type-specific sidebar on the
left, and the article in a centred scrollable column. Entered two ways —
the toggle button in the article header (chapter header for books, post
header for series), or the secondary "Immersive reading" CTA on the book
index (`/books/<slug>`) or series index (`/series/<slug>`), which links to
the first chapter/post with `?immersive=1` appended.

**Generic reader, content-type-specific shells.** The overlay
(`src/components/ImmersiveReader.tsx`) and top bar
(`src/components/ImmersiveReaderTopBar.tsx`) are content-type-agnostic —
both take `rootHref` / `rootTitle` / `currentTitle` props plus a pre-rendered
`sidebar` ReactNode. Two shells consume the reader:

- `src/components/BookReadingShell.tsx` for chapters — passes
  `<BookSidebar mode="fill" ...>` as the sidebar. Which groups are open and
  which chapters are past comes from `indexBookToc` in `src/lib/book-toc.ts`,
  shared with `BookMobileNav`.
- `src/components/PostReadingShell.tsx` for series posts — passes
  `ImmersiveSeriesSidebar`. The top bar, the sidebar and previous/next all
  follow the same `resolveSeriesScope()`: the collection in `?collection=`,
  else the post's series. A post without a series can still be opened in the
  reader from a collection it is in. The toggle is gated on `post.series`;
  non-series posts don't see a useless button.

**Layout boundaries.** The provider needs to survive client-side navigation
between sibling items within a content unit. Three layout files mount it:

- `src/app/books/[slug]/layout.tsx` — books reader (chapter-to-chapter).
- `src/app/[slug]/layout.tsx` — series posts on autoPaths URLs
  (`/<series-slug>/<post>`), which is the default.
- `src/app/posts/layout.tsx` — series posts on default-path URLs
  (`/posts/<slug>`), for sites with `series.autoPaths: false`.

Each layout file is identical: wraps `{children}` in
`<ImmersiveReadingProvider>` plus a `<Suspense>`-isolated
`<ImmersiveReadingFlagHandler />`. The three layouts each mount independent
provider instances — `enabled` state doesn't bleed between content types —
but localStorage prefs are shared (same `amytis-reader-prefs` key), so a
reader's font/theme/width choices carry across books and series.

**State + persistence.** `src/components/ImmersiveReadingProvider.tsx` holds
the context. Preferences (`fontSize`, `readingTheme`, `columnWidth`,
`sidebarOpen`) persist to `localStorage` under `amytis-reader-prefs` via the
helpers in `src/lib/immersive-reading-prefs.ts`; the read path is per-key
defensive so schema drift or hand-edited values fall back to their default
without discarding the whole blob. `enabled` and `prefsPanelOpen` are
deliberately **not** persisted — entering the reader is a per-visit intent,
not a preference.

**`?immersive=1` URL flag.** `src/components/ImmersiveReadingFlagHandler.tsx`
sits as a sibling of `{children}` inside each layout (wrapped in its own
`<Suspense>`), reads the query param via `useSearchParams`, calls
`provider.enter()`, then strips the flag via `router.replace`. The Suspense
boundary is load-bearing — `useSearchParams` triggers a static-export bailout,
so wrapping the provider instead would drag the chapter/post page out of
static prerender. Links between posts inside the reader carry the flag too
(`getImmersiveUrl()` / `useReaderLink()`), because the next post can be under
another layout, whose provider starts with the mode off.

**Overlay anatomy** (`ImmersiveReader.tsx`, `position: fixed inset-0 z-40`):

- `ImmersiveReaderTopBar` — sidebar toggle, breadcrumb (book/chapter or
  series/post), `Aa` button, exit (✕). The header is `relative z-30` so its
  `backdrop-blur-md` stacking context paints above article-area code blocks.
- `ImmersiveReadingPrefsPopover` — anchored under the `Aa` button. Four
  control groups with visual previews: font size (4 sizes, `A` letters at the
  actual size), reading theme (Auto / Light / Sepia / Dark colour swatches —
  Auto reads as a split light/dark gradient), column width (Narrow / Medium /
  Wide / Full as stacked line-icons), and a "Reset to defaults" link at the
  bottom (one-click, no confirmation). Dismisses on outside `pointerdown` or
  ESC; ESC with the popover closed exits the reader.
- Sidebar — `BookSidebar` in `mode="fill"`, without its page-mode
  positioning classes, or `ImmersiveSeriesSidebar`. Auto-collapsed below `lg`
  (one-directional: never auto-opens on resize to wide).
- Main scroll area — article centred at the column width the user picked
  (`max-w-2xl` to `max-w-none`).

**CSS scoping.** `html[data-immersive]` hides site chrome via the stable
hooks `data-site-nav` / `data-site-footer` / `data-reading-progress` /
`data-back-to-top` — defense-in-depth (the fixed overlay covers them anyway;
the window doesn't scroll while the reader is open, so the back-to-top button
would be dead weight). Reading-theme
overrides are scoped to `[data-reader-overlay]` so they don't leak outside the
reader; when `readingTheme === 'dark'` the overlay also gets Tailwind's `.dark`
class so `dark:prose-invert` fires regardless of the underlying site theme, and
the `dark` custom variant excludes the light and sepia overlay subtrees, so
they stay light on a dark site.
Shiki code blocks deliberately keep their normal theme.

## Configuration Reference (`site.config.ts`)

| Field | Notes |
| --- | --- |
| `ogImage` | Default share image, served from `public/`; a missing file fails the build. 1200×630 is recommended; the declared `og:image:width`/`height` are read from the file |
| `linkCheck` | `'warn' \| 'error' \| 'off'`: the post-export link check (see Build Pipeline); `'error'` fails the build on broken links and missing images |
| `generateOgImages` | Generate a share card per post, note and chapter without its own cover (see Share Cards); `false` in the example config |
| `nav` | Navigation links with weights |
| `social` | GitHub, Twitter, email links for the footer |
| `telaread.username` | Your Tela (telaread.com) username, `''` by default. When set, the footer's Connect column links to `https://telaread.com/@username` with `rel="me"`, which is how you claim the site on Tela. The build fails on anything but a bare username (3–30 lowercase letters, digits or `_`). On the static hosts an Amytis site deploys to, Tela reads the home page at the root of the domain, so a site served under a sub-path (a GitHub Pages project site, `user.github.io/repo`) can't be claimed this way |
| `series.navbar` | Series slugs to show in the navbar dropdown |
| `series.customPaths` | Per-series URL prefix, e.g. `{ 'weeklies': 'weeklies' }` → `/weeklies/[slug]` |
| `pagination.posts`, `pagination.series` | Items per page |
| `themeColor` | `'default' \| 'blue' \| 'rose' \| 'amber'` |
| `images.cdnBaseUrl` | Prefix for local image paths, `''` to serve them from the site. Applies to content images, video posters, covers and a cover's share image (og:image, twitter:image, JSON-LD), so every one of them must be on the CDN. Media files, generated share cards and `ogImage` stay on the site |
| `hero` | Homepage hero title and subtitle |
| `i18n` | Default locale and supported locales |
| `featured.series` | Scrollable series: `scrollThreshold` (default 2), `maxItems` (default 6) |
| `featured.stories` | Scrollable stories: `scrollThreshold` (default 1), `maxItems` (default 5) |
| `analytics.providers` | Enabled providers, e.g. `['umami', 'google']`; `[]` disables |
| `comments.provider` | `'giscus' \| 'disqus' \| null` |
| `feed.format` | `'rss' \| 'atom' \| 'both'` |
| `feed.content` | `'full' \| 'excerpt'` |
| `feed.maxItems` | Max feed items (`0` = unlimited) |
| `footer.bottomLinks` | Custom footer links (ICP, cookie policy); `text` accepts plain string or `{ en, zh }` |
| `posts.basePath` | URL prefix for all posts (default `'posts'`) |
| `posts.authors.default` | Fallback authors when a post has none in frontmatter |
| `posts.authors.showInHeader` | Show author byline below post title (default `true`) |
| `posts.authors.showAuthorCard` | Show author card at end of post (default `true`) |
| `posts.excludeFromListing` | Series slugs whose posts are hidden from `/posts` listings |
| `authors` | Per-author profiles: `bio`, `avatar`, `social[]` |

### Config sync

`site.config.ts` (this repo, i18n object form) and `site.config.example.ts`
(shipped via `create-amytis`, plain strings, single-locale, optional features
default disabled) must stay in sync. Any schema change to one must be mirrored
in the other. Locale-aware fields use `{ en, zh }` in `site.config.ts` and
plain strings in the example.

`create-amytis` copies the example over `site.config.ts` in a new site and
replaces `content/` with the starter content in
`packages/create-amytis/starter/content/`: a welcome post and the About,
Privacy and Subscribe pages, which the nav and footer always link. It removes
the demo's images from `public/images/` except the ones the starter uses
(`STARTER_IMAGES`: the avatar), along with the image optimizer's hash cache.
(From a release without starter content it keeps the demo content and only
removes the locale trees, `content/<locale>/`, which a single-language config
can't build.) It also removes what only this repo uses (`setUpNewSite` in
`packages/create-amytis/src/setup.ts`): the tests, which test the demo site's
content and config, `src/test-utils/`, `.github/`, `packages/`, the notes for
AI assistants (`CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, `.claude/`), the `test*`
scripts and the demo-only `new-weekly` script. CI's Starter site job runs
`setUpNewSite` on the checkout, then the new site's `validate` (lint,
typecheck, `build:dev`) and a link check in error mode. So the starter
content must build and link-check on its own, against the starter config.

The starter config shows features it leaves off (flows, books, a Links page,
a second language, comments, analytics) as comments. Each hint sits in the
comment above its block's opening line, never next to a value: an upgrade
merges the starter into every site's config, and a change next to a line the
owner edited would be a conflict. So the code has to work with both configs: type the example's
empty arrays, and treat locale-aware fields as `string | Record<string, string>`.
It also has to work without the tests: nothing outside them may import from
them, and with disabled features (books and flows are off in the starter) no
page may link to a page that isn't built.

Existing sites take a new release with `create-amytis upgrade`
(`packages/create-amytis/src/upgrade.ts`; user guide:
`docs/guides/upgrading-a-site.md`). The site's `package.json` version names
the release it was made from; the upgrade downloads that one and the target,
and three-way merges each file (`git merge-file` for text). `content/` and
`public/images/` are never touched; when the target release has starter
content, the upgrade counts the files in them that are still the base
release's demo files, unchanged, and points at the upgrading guide's recipe
for removing them. `package.json` merges by key.
`site.config.ts` merges against the base release's `site.config.example.ts`
with the site's title and description patched in, which is how new config
fields reach existing sites. So a new field belongs in the example like any
other, and a step owners must take by hand belongs in the changelog's
`### Upgrading from …` section, which the upgrade prints. CI's Upgrade check
job makes a site from the last release tag (`git describe … HEAD^`) with the
scaffolder that release shipped, upgrades it to the checkout, checks that it
gained the `upgrade` script, then runs its `validate` and an error-mode link
check. By default the upgrade only writes what git can undo: it stops outside
git, on uncommitted changes (checked again just before writing) and on
existing files git doesn't track. `--force` skips those git checks, but not the
others: it still stops if the site gets a new commit or version while the
upgrade downloads, never writes through a symbolic link, and never writes a
new `*.amytis-new` copy over an existing file.

### Config validation

`src/lib/config-schema.ts` holds a Zod `SiteConfigSchema` that validates
`site.config.ts` at module load — the root layout imports `siteConfig` from
there (not from `site.config` directly), so a malformed config fails the build
with a readable `[amytis]` message instead of surfacing as a cryptic runtime
error in a route (strict-build invariant). The schema accepts both shipped
shapes: every locale-aware field is `string | Record<string, string>`, so the
single-locale example and the bilingual repo config both pass. Objects use
Zod's default semantics (unknown keys ignored), so adding a config field never
breaks validation — but a renamed/mistyped *required* key is still caught. An
integration test (`tests/integration/config-schema.test.ts`) parses both
configs as a drift guard. Mirror any schema change here when you change either
config file.
