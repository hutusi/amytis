# CLAUDE.md

Guidance for Claude Code in this repo. Rules, gotchas, and pointers — not reference material.

## Project

Amytis: static digital-garden blog (Next.js 16 App Router, React 19, Tailwind v4, static export). Content in MDX / Markdown (primary), rST (legacy support); everything resolves at build time. Package manager: bun.

## Essential commands

```bash
bun dev                 # dev server (Turbopack, http://localhost:3000)
bun run lint            # ESLint
bun run test            # all tests (NOT bare `bun test` — that sweeps in Playwright e2e specs and fails)
bun run build           # production build (image optimization + Pagefind)
bun run build:dev       # faster build; regenerates public/pagefind/ for search-in-dev
bun run check-links     # link report over out/ (runs in every build; linkCheck: warn|error|off)
bun run clean           # nuke .next, out, public/posts when caches misbehave
```

Content-creation scripts, test layout, validate pipeline → `docs/CONTRIBUTING.md`.

## Architecture map

Quick "where do routes live" lookup. Full reference: `docs/ARCHITECTURE.md`.

- Standard routes follow folder names under `src/app/`: `/posts`, `/series`, `/tags`, `/notes`, `/books`, `/authors`, `/archive`, `/graph`, `/flows/[year]/[month]/[day]`. Book chapters are a catch-all: `books/[slug]/[...chapter]` (supports nested chapter IDs like `maths/linear/intro`).
- **Top-level `[slug]` and `[slug]/[postSlug]`** resolve `redirectFrom` aliases and `series.customPaths` — highest-risk dynamic surface; touch with care.
- **Locale URLs (`/zh/…`) ride the same `[slug]` tree** plus the `[slug]/[postSlug]/[...rest]` catch-all — a sibling `[locale]` segment is a Next build error. Dispatcher + params providers live in `src/lib/locale-routes.ts`; content trees under `content/<locale>/` mirror the root (see ARCHITECTURE.md "Locale Content Trees").
- Feeds at `feed.xml` / `feed.atom` / `all.xml` / `all.atom` / `flows/feed.{xml,atom}`; sitemap at `sitemap.ts`; `robots.ts` points crawlers at it; generated share cards at `og/[...path]` (`src/lib/og-images.ts` decides, `og-card.tsx` draws; fonts in `src/fonts/og/` from `scripts/build-og-fonts.py`).
- Rendering pipeline lives in `src/lib/`: Shiki (`shiki.ts`, `shiki-rst.ts`), remark/rehype plugins (`remark-github-alerts`, `remark-wikilinks`, `remark-code-group`, `remark-slide-deck`, `rehype-fence-meta`, `rehype-image-metadata`, `rehype-media-paths`, `rehype-heading-anchors`), the post-sanitize rST pass (`rst-enhance.ts`), alias/redirect resolution (`route-aliases.ts`), feeds/JSON-LD (`feed-utils.ts`, `json-ld.ts`).

## Design principles

- **Strict build over silent runtime failure.** Static export means misconfiguration must fail at build time. Use `throw` in `generateStaticParams` and similar — never silent skips or `console.warn`. Precedent: `validateSeriesAutoPaths` throws on slug collisions; `redirectFrom` alias conflicts (reserved slug or duplicate) should also throw, not produce broken redirects.
  - **Exception**: fence-language resolution in `src/lib/shiki.ts` deliberately degrades to `plaintext` + a deduped `console.warn` instead of throwing. Authors can't reliably predict Shiki's alias coverage, and "typo" vs "legitimate community alias" are indistinguishable from our side, so production deploys shouldn't fail on a single unhighlighted code block. Real typos still surface via the warn output in local/CI build logs.
  - **Exception**: share-card glyph coverage (`warnMissingOgGlyphs` in `src/lib/og-card.tsx`) warns once per character instead of throwing when the bundled fonts in `src/fonts/og/` lack a glyph; `next/og` then fetches it from Google Fonts, or draws a box offline. A box on one share card shouldn't fail a deploy.
- **Validate author input at build time; keep content portable.** Frontmatter via Zod. Files on disk stay valid `.md` / `.mdx` / `.rst` — no Amytis-specific syntax that breaks other tools.

## Integration-point rules (always go through X)

- **URLs:** always `getPostUrl()` / `getPostsBasePath()` / `getSeriesCustomPaths()` from `src/lib/urls.ts`. Never hardcode `/posts/[slug]` — posts may live at `/articles/[slug]`, custom prefixes (`series.customPaths`), or under `posts.basePath`. For an absolute URL use `absolutePageUrl()` (canonical, trailing slash) or `absoluteUrl()`, never `siteConfig.baseUrl` + a path: owners may write it with a trailing slash (guard test).
- **Page metadata:** `generateMetadata` resolves its params and calls the function for that page kind in `src/lib/page-metadata.ts`. The same kinds are served by the unprefixed routes and the locale catch-alls; `tests/integration/metadata-parity.test.ts` fails when the two set different fields, so add new kinds to it.
- **Content reads:** always via the `src/lib/content/` data layer — one module per domain (`posts.ts`, `series.ts`, `books.ts`, `flows.ts`, `notes.ts`, `authors.ts`, `related.ts`, `discovery.ts`). Frontmatter validation belongs in its Zod schemas (`content/parse.ts` and the domain modules), not in route files. Dependency direction is acyclic — `types → io/cache → series-metadata → parse → posts → series → {related, discovery}` — and enforced by `src/lib/content/dependency-graph.test.ts`.
- **Search utilities:** pure helpers (URL type detection, date extraction, title cleaning) live in `src/lib/search-utils.ts`. The index itself is Pagefind's, built from the exported HTML.
- **i18n strings:** add to `src/i18n/translations.ts`. Locale-aware config fields are `string | Record<string, string>`; resolve via `resolveLocaleValue()` from `src/lib/i18n.ts`.

## Config sync

`site.config.ts` (this repo — i18n object form, `{ en, zh }`) and `site.config.example.ts` (shipped via `create-amytis` — plain strings, single-locale, optional features default disabled) must stay in sync. Any schema change to one must be mirrored in the other.

The code must also type-check and build against the example: `create-amytis` makes it the new site's `site.config.ts`. It replaces `content/` with `packages/create-amytis/starter/content/` and prunes the demo images. It also drops the tests, `src/test-utils/`, `.github/`, `packages/` and the agent docs (`CLAUDE.md`, `AGENTS.md`, `GEMINI.md`, `.claude/`). CI's **Starter site** job builds the repo that way (`setUpNewSite`, then `validate`, then a link check that fails on broken links). Starter-config hints go in comments above each block's opening line, never beside values, so the upgrade's merge doesn't conflict with owners' edits. So app code and scripts must never import from tests, and must not lean on types only test files load. Give an empty array in it a type (`[] as Foo[]`, or TypeScript infers `never[]`), and read a locale-aware field as `string | Record<string, string>`, never as a map.

Existing sites take releases through `create-amytis upgrade` (`packages/create-amytis/src/upgrade.ts`), which merges new `site.config.example.ts` fields into their config. CI's **Upgrade check** job upgrades a site made from the last release tag to the checkout and builds it. Anything site owners must do by hand goes in the CHANGELOG's `### Upgrading from …` section, which the upgrade prints.

## Gotchas (things Claude will get wrong on first try)

Feature-local gotchas live in path-scoped rules under `.claude/rules/` and auto-load when you touch matching files: `rst.md` (docutils setup, sanitize-html allowlist, disk-cache version) and `immersive-reading.md` (chrome-hiding hooks, provider boundaries, prefs persistence).

- **`turbopackIgnore` on fs reads.** Any `fs.readFileSync()` path expression must be preceded by `/* turbopackIgnore: true */` (see `src/lib/rehype-image-metadata.ts`). Missing it causes incorrect bundling. Inside `src/lib/content/` every read goes through `readUtf8File` in `content/io.ts` (the single annotated site, enforced by a guard test) — don't add bare `fs.readFileSync` calls there.
- **AVIF/WebP images skip the optimizer.** `shouldBypassImageOptimization()` (`src/lib/image-utils.ts`) forces `unoptimized` for `.avif`/`.webp` sources — they render correctly but are served as-is with no responsive srcset (workaround for an upstream `next-image-export-optimizer` AVIF path bug). Use `.jpg` / `.png` when responsive variants matter. Don't add schema-level AVIF rejection — that would contradict the bypass. See `docs/TROUBLESHOOTING.md`.
- **Unicode slugs.** Dynamic route pages use `safeDecodeParam()` / `resolveFromParam()` from `src/lib/route-params.ts` to try decoded / raw / NFC / NFD variants — don't shortcut with bare `decodeURIComponent()` (it throws on malformed input) and don't redefine these helpers locally. When touching dynamic routes, verify both ASCII and Unicode slugs.
- **`generateStaticParams` returns raw values.** Don't `encodeURIComponent` route params; Next.js handles encoding. Don't link to placeholder routes like `/posts/[slug]` — always link to concrete URLs.
- **Locale trees: the file's location IS its language.** `content/zh/posts/foo.md` twins `content/posts/foo.md` by identical tree-relative path (`treePath`); there is no `lang` frontmatter. Sibling variants (`about.zh.mdx`) THROW with a migration hint. Locale codes (incl. the default) are reserved URL segments — a series/page/alias/basePath named `en`/`zh` fails the build. Generation is sparse: a `/zh/` page exists iff the zh tree holds it. No alias pages under locale prefixes — migration `redirectFrom` sources live at old unprefixed paths, targets localize via entity-carried `getPostUrl(post.locale)`. Never hardcode `'en'`/`'zh'` in locale plumbing (`src/lib/locale-*`, `content/io.ts`); with `defaultLocale: 'zh'` the root tree is Chinese and `/en/` is the prefix.
- **`fix-locale-html-lang.ts` must run BEFORE Pagefind in the build chain.** It stamps `<html lang>` under `out/<locale>/**`; Pagefind splits its index by that attribute (CJK segmentation + no cross-language duplicates). Reordering silently merges the indexes.
- **Series format is locked.** A series index can be `index.md` / `.mdx` / `README.md` / `README.mdx` / `index.rst` / `README.rst` (first match wins). All child posts must match. Mixing formats is a build error.
- **Pagefind index.** `bun run build:dev` regenerates `public/pagefind/`; search returns stale results until you rerun it after content changes.
- **A new detail surface must carry `data-pagefind-body` or it vanishes from search.** Once any page marks a region, Pagefind skips every page without one. Mark the header + body (not related posts / nav / comments), add `data-pagefind-meta="title"` to its `<h1>`, put one `data-pagefind-filter="type:Post|Flow|Book|Note"` on its first body element (the search tabs count and filter by it), and add the file to `tests/tooling/pagefind-surfaces.test.ts`.
- **`trailingSlash: true` is load-bearing.** Lets co-located post assets (`posts/slug/images/`) coexist with `posts/slug/index.html`. Don't flip it in `next.config.ts`.
- **Shiki highlighter is a `globalThis` singleton.** Never instantiate it per render — `createHighlighter` loads Oniguruma WASM + grammars (~1–2 s). See `src/lib/shiki.ts`.
- **Fence meta needs `rehype-fence-meta` BEFORE `rehype-raw`.** `mdast-util-to-hast` stores fence meta on `node.data.meta`, which `rehype-raw` drops during HTML round-trip. The plugin copies it to a real `data-meta` attribute first. Order matters in `MarkdownRenderer.tsx`.
- **GitHub alerts (`> [!NOTE]`, etc.) need the custom `remarkGithubAlerts` plugin.** `remark-gfm` v4 does NOT transform `[!TYPE]` blockquotes — they pass through as plain blockquotes with the literal marker visible. The custom plugin in `src/lib/remark-github-alerts.ts` is what detects them and routes to `<GithubAlert>`. If a future remark-gfm adds native alert support, that's a regression to watch for (covered by an integration test).
- **Dark-only CSS goes inside `@media screen`.** Print is always light because every `.dark` / `html.dark` rule in `globals.css` (and the `dark:` custom variant) sits in a screen block; a new dark rule outside one turns printouts dark. `tests/tooling/print-css.test.ts` enforces it. New page chrome needs `print:hidden` and an entry in `tests/tooling/print-chrome.test.ts`.
- **KaTeX CSS is a vendored `<link>`, never a CSS import.** `KatexStyles` renders `<link rel="stylesheet" precedence="katex">` to `/vendor/katex/<version>/katex.min.css`, which `scripts/copy-vendor-assets.ts` copies from `node_modules` before `bun dev` and in every build (via copy-assets). Never `import 'katex/dist/katex.min.css'` anywhere — any CSS import in the article module graph, even behind `next/dynamic`, becomes render-blocking CSS on every article page (it was linked on ~270 pages, ~60 had math). A tooling guard enforces this.
- **Don't add `'use client'` to a presentational component just for translations.** Use the `T` / `TLocale` / `TLabel` client leaves from `src/components/T.tsx` — they carry the language reactivity (and the one `suppressHydrationWarning` site) while the structural component stays a Server Component. Exception: components that select per-content locale data (like `SimpleLayoutHeader`'s `contentLocales[language]`) are genuinely language-reactive and stay client.
- **Never hand a full `PostData` / `NoteData` / `FlowData` to a client component.** Every prop is serialized into the page's RSC payload, used or not, so the whole article source ships with it (it was over half the bytes of a tag page). Type the prop `ClientSafe<…>` (`src/lib/content/types.ts`), which rejects full records at typecheck, and project with `toPostListItems` / `toNoteListItems` / `toFlowIndexItems` / `toPostNavItems`.
- **Cards, list rows, tag chips, the desktop menu, the footer and the home page's "All …" links use `IntentLink`, not `next/link`.** `<Link>` prefetches every link that scrolls into view, about three requests each on a static export; `src/components/IntentLink.tsx` waits for hover, focus or touch. A link in a closed dropdown counts as in view. Breadcrumbs, previous/next, pagination, main buttons and the open phone menu keep `<Link>`.
- **`cn()` is clsx only — it does not merge conflicting Tailwind utilities.** tailwind-merge was dropped (8.6KB on most pages for one conflict). Tailwind v4 orders utilities by property, so `cn('p-2', 'p-4')` keeps both and the stylesheet picks the winner, not argument order. Never pass two utilities for one property; add a variant constant in `src/lib/ui-classes.ts` (like `COVER_ZOOM_SLOW`) or pick one conditionally.
- **Single-line block math `$$ x $$` is silently inline.** `micromark-extension-math` (under `remark-math` v6) requires the `$$` markers on their own lines — single-line collapses to *inline* math (no `katex-display` wrapper, no centering, no display margin) and looks like a subtly under-styled formula. `src/lib/normalize-vuepress-math.ts` expands single-line `$$ x $$` to opener / body / closer before parsing, so authored content stays portable. If a chapter formula stops centering, suspect the normalizer's regex first.

## Development workflow

For a new feature or non-trivial change:

- **Branch.** Work on a dedicated `<type>/<topic>` branch off `main`, not directly on `main`.
- **Commit in focused slices.** One commit per logical slice (e.g. split a dead-code removal from the feature that replaces it). Keep `bun run lint` green at each commit so the branch stays bisectable. Conventional Commits: `feat | fix | refactor | perf | chore | docs | test | release`; subject under ~70 chars; body explains *why*; no `Co-Authored-By` trailers.
- **Tests + docs in the same change.** Update `docs/ARCHITECTURE.md` / `docs/CONTRIBUTING.md` / `docs/TROUBLESHOOTING.md` alongside seam/workflow/invariant changes — not as a follow-up.
- **Open a PR** into `main` when the branch is green. Do not add the `🤖 Generated with [Claude Code]` footer to PR descriptions. Pushing, and opening PRs are actions the user authorizes — don't push or open a PR unless asked.

## Verifying a change

- **Default verify loop: `bun run lint && bun run test` only.** Stop here.
- **Do NOT run `bun run build:dev` (or `bun run build` / `bun run validate`) unless the user asks OR it is genuinely needed.** It takes ~1–2 minutes (Turbopack compile + 800+ static pages + Pagefind index) and the cost adds up fast across many small steps. None of these are "needed" on their own: markdown pipeline edits, schema changes, route moves, branch tip, pre-PR readiness, "just to be safe."
- "Genuinely needed" means lint+test **cannot** catch the failure mode you're worried about — e.g. a strict-build invariant that only fires during static export (a `throw` in `generateStaticParams`, a `redirectFrom` collision, a Zod-schema failure that only triggers on real content). If unsure, prefer asking over running.
- `bun run validate` chains lint + test + build:dev; same rule — same bar.
- Touched `src/lib/content/**`, `src/lib/urls.ts`, or `site.config.ts`? Add an integration test under `tests/integration/`.
- Touched any dynamic route? Verify both ASCII and Unicode slugs render.

## Context compression hints

When compressing history, preserve in priority order:

1. **Build-time invariants touched** — strict-build/throw boundaries, Zod schemas, `site.config.ts` shape, helpers in `src/lib/urls.ts` / `src/lib/content/**`.
2. **Modified files and why** — file list with one-line reasons, not the diff.
3. **Verification status** — `bun run lint && bun run test` (and `build:dev` if run) pass/fail.
4. **Cache version bumps** — `RST_RENDERER_DISK_CACHE_VERSION` etc.; easy to lose after compression.
5. **Open TODOs and rollback notes.**
6. **Tool output**: drop; keep pass/fail summary only.

## Where to find more

- `docs/ARCHITECTURE.md` — route map, content model, components, data layer, frontmatter schemas, full configuration reference
- `docs/CONTRIBUTING.md` — full command list, test layout, content-creation scripts
- `docs/TROUBLESHOOTING.md` — known issues (AVIF, dev-mode browser-extension CSP/SharedStorage noise)
- `docs/ALERTS.md` / `docs/CODE-BLOCKS.md` / `docs/SLIDES.md` / `docs/EMBEDS.md` / `docs/DIGITAL_GARDEN.md` — content-feature references (alert callouts, code-block features, slide decks, iframe embeds and interactive demos, garden philosophy)
- `docs/deployment.md` — production deploy steps
- `docs/guides/` — task-oriented walkthroughs (e.g. `importing-vuepress-books.md`)
- `site.config.ts` — live config (read it directly; don't infer from this file)
