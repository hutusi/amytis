# Embeds and Interactive Demos

Embed a video player, a podcast, or your own interactive demo with a plain
HTML `<iframe>`. Amytis sizes it from the attributes you write. An iframe that
loads a page from your own site counts as a demo, and a demo also gets a
caption row, an "Open in new tab" link, print and feed fallbacks, the site's
theme and, if you ask for it, automatic height.

The syntax is standard HTML, the same in `.md` and `.mdx`, so the file stays
portable: other Markdown tools render the same iframe. rST content does not
support iframes (its sanitizer strips them).

## A demo next to the post

Write the demo as a standalone HTML page and keep it in a folder post (copy-assets
copies every non-Markdown file in the folder):

```
content/posts/raft-explained/
  index.mdx
  demos/raft.html      ← loads ./raft.js and ./raft.css relative to itself
  demos/raft.js
  demos/raft.css
```

Embed it with a figure:

```html
<figure>
  <iframe src="./demos/raft.html" height="480" title="Raft leader election"></iframe>
  <figcaption>Click a node to kill it and watch a new leader get elected.</figcaption>
</figure>
```

- **`src`**: a path next to the content (`./demos/raft.html`) resolves against
  the content's folder, on its page, in the flow stream, on series
  `autoPaths`/`customPaths` URLs and in feeds (`rehype-media-paths`). A
  site-absolute path (`/demos/x.html`, for a demo in `public/` or in another
  post's folder) and an `https://` URL work too. A path that climbs out of the
  content's folder (`../other/demo.html`) is left as written; use a
  site-absolute path instead.
- **`title`**: what screen readers announce for the frame. Without one, the
  caption's text is used, then the file name.
- **`<figure>` / `<figcaption>`** are optional: a bare local `<iframe>` gets a
  figure of its own, with only the "Open in new tab" link under it.
- Keep the whole figure in one HTML block, with no blank lines inside it, or
  Markdown ends the block early. Inline HTML in the caption (`<code>`, `<a>`,
  `<strong>`) works as written; Markdown in the caption needs blank lines
  around it.
- A file-based post (`my-post.mdx`) copies only the files it references, so a
  demo that loads its own scripts or styles belongs in a folder post.
- In `bun dev`, run `bun scripts/copy-assets.ts` once to copy the demo into
  `public/`, and again after you change it.

## Sizing

| You write | The frame is |
|---|---|
| `height="480"`, with no `width` or `width="100%"` | full column width, 480px tall |
| `width="800" height="600"` | full width, keeping the 4:3 ratio (a YouTube `560×315` code keeps 16:9) |
| neither | full width, 16:9 |
| `height="480" data-autoheight` | 480px until the demo loads, then as tall as its content (see below) |
| an inline `style="…"` | exactly as written: `width`, `height` and `class` are kept |

`px` values work (`height="175px"`). Every iframe loads lazily unless it says
`loading="eager"`.

The inline style is the escape hatch: an iframe with one renders exactly as
written. Use it for a player that needs a fixed size or margins of its own,
or for an embed code that already has its own wrapper `<div>`.

## Automatic height

`data-autoheight` fits the frame to the demo's content height whenever the
content resizes: when it loads, and when it expands a panel or adds rows. It
works only for a demo the page can read: one on your own site, either with
no `sandbox` attribute or with a `sandbox` that includes `allow-same-origin`.
A cross-origin demo, or one sandboxed without `allow-same-origin` (which
gives it an opaque origin of its own), stays at its `height`, and a demo
that navigates to such a page goes back to it. That `height` is also what
readers without JavaScript and other Markdown tools see, so give a sensible
one.

Don't size the demo's page to the viewport (`height: 100vh`, or
`html, body { height: 100% }`) when you use it: its content then follows the
frame instead of the other way round. A demo sized in more than `100vh` would
grow forever, so the frame stops at 10000px.

## Theme

Amytis tells every local demo the site theme (`light` or `dark`) when it loads
and whenever the reader switches theme. A demo that reads none of these
stays as it is:

- **`data-theme` on the iframe element.** A same-origin demo can read it
  before its first paint: `window.frameElement?.dataset.theme`. The page
  sets it once its own script has loaded, so a demo that loads before then
  (near the top of a page, on a slow connection) finds nothing and starts
  in its fallback, such as the system theme in the example below. The
  `<html>` attribute and the message switch it as soon as the page's script
  runs.
- **`data-theme` on the demo's `<html>`**, for same-origin demos, so CSS can
  key off it: `html[data-theme="dark"] { … }`.
- **A message**, which also reaches a sandboxed or cross-origin demo:
  `{ type: 'amytis:theme', theme: 'dark' }`.

```html
<script>
  // In the demo's <head>: start in the site's theme, then follow it.
  document.documentElement.dataset.theme = window.frameElement?.dataset.theme
    ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  addEventListener('message', (event) => {
    if (event.data?.type === 'amytis:theme') document.documentElement.dataset.theme = event.data.theme;
  });
</script>
<style>
  :root { --bg: #fff; --fg: #1f2937; color-scheme: light; }
  html[data-theme="dark"] { --bg: #111827; --fg: #e5e7eb; color-scheme: dark; }
  body { background: var(--bg); color: var(--fg); }
</style>
```

Amytis never sets `color-scheme` on a demo itself: a demo that doesn't support
dark would turn dark while keeping its own hard-coded colors. The showcase
post's `content/posts/multimedia-showcase/demos/bubble-sort.html` is a
complete example.

## Print, feeds, search and the link check

- **Print**: an iframe prints as a blank box, so a demo's frame is replaced
  on paper by its caption and the line "Interactive demo:" with its absolute
  URL. The "Open in new tab" link doesn't print.
- **Feeds**: feed readers strip iframes and run no JavaScript, so in RSS and
  Atom a demo becomes a link, "Open the interactive demo: <title>", followed
  by its caption. External embeds (YouTube etc.) stay iframes; some readers
  show them.
- **Sandboxed demos** get no link and no printed URL anywhere, and stay
  iframes in feeds (see [Security](#security)).
- **Search**: the caption is indexed with the post; the demo's own page is
  not (it has no `data-pagefind-body`).
- **Link check**: the post-build link check (`linkCheck`) checks every
  iframe `src` like a link. A missing demo is reported as a broken link, and
  fails the build under `linkCheck: 'error'`. The demo's own page is checked
  too, so its relative links must resolve against its own URL.

## Security

A demo kept in your site is a page of your site: its scripts run at your
site's origin. They can read the embedding page and its `localStorage`, and
the demo's URL can be opened on its own, where it can show anything under
your domain. That is fine for demos you wrote. Treat it as publishing their
code on your domain.

**Host HTML you didn't write on another origin.** Use CodePen, a service
like it, or a separate domain you control, and embed it as an external
iframe. A `sandbox` attribute doesn't make such a file safe to keep in your
site. It limits only the embedded copy, and anyone can still open the file's
URL directly, without the sandbox.

`sandbox` is still useful to limit what your own demo may do, for example
`sandbox="allow-scripts"` to stop it from navigating the page. Amytis then
never links to it: it shows no "Open in new tab" link, prints no URL, and
stays an iframe in feeds, because a page opened on its own would run without
the sandbox you asked for. A sandboxed demo still gets the theme message.
Without `allow-same-origin` it runs at an opaque origin of its own, so
automatic height and the `data-theme` attributes can't reach it. With
`allow-same-origin` they work as for any demo of your site. Combining
`allow-scripts` with `allow-same-origin` removes the sandbox's protection: the
demo can remove the attribute itself.

## Implementation

- `src/lib/rehype-embeds.ts` sorts each iframe into a sizing class and builds
  a local demo's figure, frame, print note and caption row (feed mode: the
  link). It runs after `rehype-media-paths` in `MarkdownRenderer` and after
  `rehype-absolute-urls` in `markdown-to-html`.
- The `iframe` and `figure` overrides in `src/components/markdown-components.tsx`
  apply the size and mount `EmbedControls` in a local demo's figure.
- `EmbedControls` is a small gate that loads `EmbedRuntime` (theme sync and
  automatic height) on demand after hydration, like the slide-deck runtime;
  `tests/tooling/client-bundle-guard.test.ts` keeps it off pages without a
  demo.
