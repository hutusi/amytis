# Troubleshooting

## False-positive Chrome console warnings in dev mode

**Related issue:** [#33](https://github.com/hutusi/amytis/issues/33)

When running `bun dev` and opening the site in Chrome with certain browser extensions installed, you may see two console messages that look like project bugs:

- **Error**: `Content Security Policy of your site blocks the use of eval in JavaScript.`
- **Warning**: `Deprecated feature used; the Shared Storage API is deprecated and will be removed in a future release.`

**These are not bugs in the project.** Investigation confirmed:

- The dev server sends no `Content-Security-Policy` header
- No meta CSP tag exists in the generated HTML
- No `eval()` or `new Function()` calls exist in the compiled JS chunks
- No `sharedStorage` references exist anywhere in the project or its dependencies

The messages come from **browser extensions** (e.g. uBlock Origin, Privacy Badger) that inject their own CSP headers or access the Shared Storage API internally. Chrome attributes these to "your site" even though the project is not the source.

**To verify:** Open `http://localhost:3000` in a Chrome Incognito window with extensions disabled — both messages will be gone.

## A new post's page errors once in dev mode

In `bun dev`, the first visit to a page whose file you just added can fail with
`missing param … in "generateStaticParams()"`. Next's dev server answers that request from its previous
list of pages and refreshes the list in the background. Reload once more. If the error stays, the URL
doesn't match the file: check the slug, and `draft` or `date` in the frontmatter.

## Build fails with "site.config.ts references site assets that do not exist"

`scripts/copy-assets.ts` (the first step of every build script) checks that the site-relative paths in `ogImage`, `logo.src` and `logo.favicon` exist under `public/` (the favicon may also be an app-directory icon such as `src/app/favicon.ico`). A missing file would otherwise break every social share card (og:image, twitter:image, JSON-LD, the RSS `<image>`) or the tab icon on every page with no build error.

Fix: add the file, point the field at an existing file, or use an absolute URL (hosted assets are not checked). A default 1200×630 `public/og-image.png` ships with the template — replace it with your own artwork rather than deleting it.

## Some characters render in a different sans-serif font

The bundled Inter files are subset to Latin, Latin Extended-A, pinyin tone vowels, Greek, punctuation, arrows and math symbols. Text in other scripts — Cyrillic, Vietnamese, IPA, combining accents — falls back to the system sans-serif, the same way CJK text always has. It stays readable, just not in Inter.

Fix: add the Unicode range to `UNICODE_RANGES` in `scripts/subset-inter.py` and re-run it against the full upstream Inter files (see "Maintenance Tools" in `docs/CONTRIBUTING.md`). Each added script costs roughly 3–10 KB per weight on every page.

## Share cards show boxes instead of some characters

Generated share cards (`generateOgImages`) render with the fonts in `src/fonts/og/`, which cover Latin text and the 20,992 hanzi of the CJK Unified Ideographs block (U+4E00–U+9FFF: common and rarer simplified and traditional characters), plus any other character the cards drew when the font was built that Noto Serif SC has. For any other glyph, such as a hanzi from Extension A or B, kana or Cyrillic, `next/og` downloads a font from Google Fonts during the build. Emoji are different; see the next section. Online that just works; offline, behind a firewall that blocks Google, or in mainland China it can't, and the card prints a box for that character. The build itself does not fail.

The build names those characters before rendering: `[og] The share-card fonts in src/fonts/og/ can't draw these characters:`, then each one with its code point and the cards that use it. Offline, `next/og` then logs `Failed to load dynamic font for … ConnectTimeoutError (attempted address: fonts.googleapis.com:443 …)` for each one after a 10-second wait.

Fix: rerun `scripts/build-og-fonts.py` (see "Maintenance Tools" in `docs/CONTRIBUTING.md`). It reads what the cards draw (titles, series and book names, authors, the site name, drafts and the placeholder card included) through `bun scripts/og-card-chars.ts`, and adds every character Noto Serif SC has to the Chinese subset. It prints any it couldn't add.

A line ending "a font rebuild can't change" is a letter with a mark on it that has no precomposed form, such as `q́`, in the series label, date or authors. Satori takes a mark from the same font as its letter, and Inter, which sets those lines, has no combining marks. Drop the mark there, or let that card download its font.

## Share cards fail on emoji in an offline build

`next/og` never draws emoji from a font. It downloads each one as an SVG from `cdn.jsdelivr.net` (Twemoji) during the build. That includes a symbol the fonts have when it carries the emoji variation selector, such as `❤️`. Unlike a missing font, a failed emoji download isn't caught: the card's render rejects, and the static export fails with it. Before rendering, the build lists them: `[og] Share cards draw these emoji:`, then each one with its code points and the cards that use it.

Fix: build where `cdn.jsdelivr.net` is reachable, or take the emoji out of those titles, series names or authors. A bare symbol such as `❤` without the selector is drawn from the bundled fonts if they have it. Rerunning `scripts/build-og-fonts.py` doesn't help here.

## AVIF/WebP source images bypass the optimizer (served as-is)

**Related upstream issue:** [Niels-IO/next-image-export-optimizer#263](https://github.com/Niels-IO/next-image-export-optimizer/issues/263)

`next-image-export-optimizer` has a bug with AVIF source files when `storePicturesInWEBP=true`: it writes `.WEBP` output to disk but `ExportedImage` generates `srcset` paths with the original `.AVIF` extension — pointing at files that do not exist, so production 404s.

Amytis works around this in `shouldBypassImageOptimization()` (`src/lib/image-utils.ts`): `.avif` and `.webp` sources render with `unoptimized`, so `ExportedImage` emits the raw `src` and no broken `srcset`. AVIF covers therefore **render correctly** — they are just served as-is. WebP is bypassed too because user-supplied WebP files are usually already compressed; re-encoding them buys little.

**Trade-off:** bypassed formats get no responsive size variants. Use `.jpg` / `.png` when you want the optimizer to generate the responsive WebP set; use `.avif` / `.webp` when a single pre-optimized file is fine.

## `bun run build` fails on Windows with a `validator.ts` "Cannot find module" type error

**Symptom** (Windows only; macOS/Linux build fine):

```
We detected TypeScript in your project and reconfigured your tsconfig.json file for you.
  - include was updated to add '.next/dev/types/**/*.ts'
Running TypeScript .Failed to type check.
.next/dev/types/validator.ts:98:39
Type error: Cannot find module '../../../src/app/books/[slug]/[chapter]/page.js'
```

**Cause.** `next dev` and `next build` write route-type files to *different* directories:
`next build` → `.next/types/`, `next dev` → `.next/dev/types/`. A `.next/dev/types/validator.ts`
left over from an older `next dev` run can still reference a route that has since been renamed
or removed (here, `books/[slug]/[chapter]` → `books/[slug]/[...chapter]`). Next.js force-adds
`.next/dev/types/**/*.ts` to `tsconfig.json`'s `include` on every build (and re-adds it if you
remove it — see [vercel/next.js#85028](https://github.com/vercel/next.js/issues/85028)), so its
in-build type checker loads that stale file and fails. `.next/` is gitignored, so only the
machine holding the stale artifact is affected.

**Resolution (already committed).** `tsconfig.json` excludes the dev-only route types so they
are never type-checked, which `next dev`'s tsconfig reconfiguration can't undo (Next only adds
to `include`, never to `exclude`):

```jsonc
"exclude": ["node_modules", ".next/dev/types"]
```

If a machine still has a stale `.next/`, clear it once with `bun run clean`, then `bun run build`.

## Production build stalls at "Creating an optimized production build"

`bun run build` / `bun run build:dev` run `next build`, which on Next 16 uses **Turbopack** by default.
If the build hangs at *"Creating an optimized production build …"* and never progresses, fall back to the
Webpack builder via the dedicated script:

```bash
bun run build:webpack
```

`build:webpack` mirrors `build` exactly — the same asset-copy, knowledge-graph, image-optimizer, and Pagefind
steps — and only swaps `next build` for `next build --webpack`. Prefer it over a bare `next build --webpack`,
which skips the surrounding pipeline and produces an incomplete/stale export.

**Status** — this is **not reproducible on all machines**: on the maintainer's setup the default Turbopack
build completes the full static export (~380 pages) in well under a minute, cold. A stall has been observed
in other environments (CI / different Node or bun versions), so it appears environment-specific or
intermittent rather than a repo misconfiguration — hence the scripts are left on the Turbopack default. The
Webpack builder produces an equivalent export, so `--webpack` is a safe unblock if you hit it. The
image-optimizer and Pagefind steps run *after* `next build`, so a stall there is a separate issue.

## Windows: use `npm install` (bun's installer is unreliable on Windows)

On Windows, `bun install` does not produce a working `node_modules` for this project — but the **bun
runtime is fine**, so once dependencies are installed with npm, `bun run build` / `bun dev` / `bun run
test` all work normally.

**Install dependencies with npm on Windows:**

```bat
:: from the project root
rmdir /s /q node_modules
npm install
bun run build
```

(`bun.lock` stays the source of truth; the `package-lock.json` npm creates is git-ignored — don't commit
it. macOS/Linux/CI keep using `bun install`.)

**Why** — two distinct `bun install` failure modes on Windows, neither of which npm has:

- **Isolated (bun's workspace default)** builds a symlinked `node_modules/.bun/` store. `shiki` (a
  top-level symlink) and `postcss` (a child dep of `sanitize-html`, reachable only through the symlink
  chain) then fail to resolve — the build dies with `Module not found: Can't resolve 'postcss' / 'shiki'`
  under *both* Turbopack and Webpack (proving it's a `node_modules`-resolution problem, not a bundler one).
- **Hoisted (`bun install --linker=hoisted`)** instead fails with `could not create process / Bun failed
  to remap this bin to its proper location within node_modules / corrupted node_modules directory`, which
  persists even after `bun install --force`.

npm's flat layout sidesteps both: real top-level directories and Windows-correct bin shims.

> The Turbopack warnings about `spawnSync` in `rst-renderer.ts` matching thousands of files (and the
> `next.config.ts` NFT note) are unrelated, build-time-only, and harmless — `turbopackIgnore` does not
> apply to `spawnSync`. They appear on every platform and do not fail the build.
