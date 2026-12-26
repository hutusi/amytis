import { describe, expect, test } from "bun:test";
import {
  generateExcerpt,
  calculateReadingMinutes,
  calculateReadingMinutesFromText,
  calculateWordCount,
  calculateWordCountFromText,
  getHeadings,
  extractContentMetrics,
} from "./text-metrics";

describe("text metrics", () => {
  describe("generateExcerpt", () => {
    test("should return content as is if short enough", () => {
      const text = "Hello world";
      expect(generateExcerpt(text)).toBe("Hello world");
    });

    test("should truncate content longer than 160 chars", () => {
      const longText = "a".repeat(200);
      const excerpt = generateExcerpt(longText);
      expect(excerpt.length).toBe(163); // 160 + "..."
      expect(excerpt.endsWith("...")).toBe(true);
    });

    test("should strip markdown headers", () => {
      const text = "# Header\nContent";
      expect(generateExcerpt(text)).toBe("Header Content");
    });

    test("should strip bold and italic", () => {
      const text = "This is **bold** and *italic*";
      expect(generateExcerpt(text)).toBe("This is bold and italic");
    });

    test("should strip links but keep text", () => {
      const text = "Check [this link](https://example.com)";
      expect(generateExcerpt(text)).toBe("Check this link");
    });

    test("should not leak URLs into the excerpt", () => {
      const text = "See [the docs](https://example.com/very/long/path) for details";
      const result = generateExcerpt(text);
      expect(result).toBe("See the docs for details");
      expect(result).not.toContain("https://");
    });

    test("should keep wikilink display text or slug", () => {
      const text = "See [[my-note|the note]] and [[another-note]] for context";
      expect(generateExcerpt(text)).toBe("See the note and another-note for context");
    });

    test("should drop ::: container marker lines", () => {
      const text = ":::tip Some title\nThe advice itself\n:::";
      expect(generateExcerpt(text)).toBe("The advice itself");
    });

    test("should drop GitHub alert markers but keep the alert body", () => {
      const text = "> [!NOTE]\n> Something worth knowing";
      expect(generateExcerpt(text)).toBe("Something worth knowing");
    });

    test("should strip raw HTML and custom-element tags", () => {
      const text = 'Before <rss-feed url="https://example.com/feed" /> and <em>after</em> text';
      expect(generateExcerpt(text)).toBe("Before and after text");
    });

    test("should keep tags written as inline code, without the backticks", () => {
      expect(generateExcerpt("Use `<br>` here")).toBe("Use <br> here");
      expect(generateExcerpt("standard HTML `<iframe>`, `<video>`, and `<audio>` tags work"))
        .toBe("standard HTML <iframe>, <video>, and <audio> tags work");
      expect(generateExcerpt('`</details>`, `<img src="a.png" />` and `<my-element>`'))
        .toBe('</details>, <img src="a.png" /> and <my-element>');
      expect(generateExcerpt("用 `<video>` 标签播放视频")).toBe("用 <video> 标签播放视频");
    });

    test("should keep the attributes of quoted tags as written", () => {
      expect(generateExcerpt('Use `<img src="foo_bar.png" alt="__a__" />` here')).toBe('Use <img src="foo_bar.png" alt="__a__" /> here');
      expect(generateExcerpt('**Set** `<span data-value="*">` or `<a href="$1" title="[b](c)">`, _please_'))
        .toBe('Set <span data-value="*"> or <a href="$1" title="[b](c)">, please');
      for (const tag of ['<span title="[[a|b]]">', '<img alt="1 < 2" src="foo_bar.png">', '<a title="a > b" href="foo_bar">'])
        expect(generateExcerpt(`Use \`${tag}\` here`)).toBe(`Use ${tag} here`);
    });

    test("should keep other inline code as written too", () => {
      expect(generateExcerpt("_Set_ `foo_bar_baz`, `a * b`, `[[slug|text]]` and [`x[0]`](/x)")).toBe("Set foo_bar_baz, a * b, [[slug|text]] and x[0]");
      expect(generateExcerpt("[[some-note|the `note_a`]] and `> [!NOTE]`")).toBe("the note_a and > [!NOTE]");
    });

    test("should read code between double backticks as code, and the text around it as text", () => {
      expect(generateExcerpt("Use ``foo`` or [read more](/docs) about ``bar``.")).toBe("Use foo or read more about bar.");
      expect(generateExcerpt("`` a `b` `` and **bold**, `x_y`")).toBe("a `b` and bold, x_y");
    });

    test("should not take escaped backticks for code", () => {
      expect(generateExcerpt("Show \\`**bold**\\` and `a_b`")).toBe("Show \\`bold\\` and a_b");
      // Inside code a backslash is only a backslash.
      expect(generateExcerpt("The `C:\\` drive and `a_b`")).toBe("The C:\\ drive and a_b");
    });

    test("should strip real tags next to quoted ones", () => {
      expect(generateExcerpt("<p>The `<em>` tag is <em>nice</em></p>")).toBe("The <em> tag is nice");
    });

    test("should strip tags between stray backticks of two paragraphs", () => {
      expect(generateExcerpt("A stray ` here\n\n<b>bold</b> and ` there")).not.toContain("<b>");
    });

    test("should count a quoted tag's brackets toward the length limit", () => {
      const excerpt = generateExcerpt(`${"a".repeat(150)} \`<iframe>\` ${"b".repeat(50)}`);
      expect(excerpt).toBe(`${"a".repeat(150)} <iframe> ...`.replace(" ...", "..."));
    });
  });

  describe("calculateReadingMinutes", () => {
    test("short content returns 1 minute (floor)", () => {
      const text = "Hello world, this is a short post.";
      expect(calculateReadingMinutes(text)).toBe(1);
    });

    test("600 words returns 3 minutes", () => {
      const words = Array(600).fill("word").join(" ");
      expect(calculateReadingMinutes(words)).toBe(3);
    });

    test("empty content returns 1 (floor)", () => {
      expect(calculateReadingMinutes("")).toBe(1);
    });

    test("strips markdown formatting before counting", () => {
      // 400 actual words surrounded by markdown syntax
      const words = Array(400).fill("**word**").join(" ");
      expect(calculateReadingMinutes(words)).toBe(2);
    });

    test("counts Chinese characters at 300 cpm", () => {
      const han = "中".repeat(600);
      expect(calculateReadingMinutes(han)).toBe(2);
    });

    test("combines Latin words and Chinese characters", () => {
      const latinWords = Array(200).fill("word").join(" ");
      const han = "中".repeat(300);
      const mixed = `${latinWords} ${han}`;
      expect(calculateReadingMinutes(mixed)).toBe(2);
    });
  });

  describe("calculateWordCount", () => {
    test("empty content returns 0", () => {
      expect(calculateWordCount("")).toBe(0);
    });

    test("Latin words: each whitespace-bounded token counts once", () => {
      expect(calculateWordCount("Hello world, this is a short post.")).toBe(7);
      expect(calculateWordCount(Array(600).fill("word").join(" "))).toBe(600);
    });

    test("Chinese characters count per-character", () => {
      expect(calculateWordCount("中".repeat(600))).toBe(600);
    });

    test("mixed Latin + Chinese sums both counts", () => {
      const latin = Array(200).fill("word").join(" ");
      const han = "中".repeat(300);
      expect(calculateWordCount(`${latin} ${han}`)).toBe(500);
    });

    test("strips fenced code blocks before counting", () => {
      const src = ["pre", "```", "code line one two three", "```", "post"].join("\n");
      // Only "pre" and "post" count.
      expect(calculateWordCount(src)).toBe(2);
    });

    test("strips inline HTML tags before counting", () => {
      expect(calculateWordCount("hello <span>world</span> again")).toBe(3);
    });

    test("strips markdown link syntax, keeps link text", () => {
      expect(calculateWordCount("See [the docs](https://example.com) here")).toBe(4);
    });

    test("matches calculateReadingMinutes on the same input", () => {
      // The two metrics share a tokenizer; both should agree on the underlying
      // token counts. 600 Latin words → 600 wordCount, 3-minute reading time.
      const text = Array(600).fill("word").join(" ");
      expect(calculateWordCount(text)).toBe(600);
      expect(calculateReadingMinutes(text)).toBe(3);
    });
  });

  describe("plain-text variants (Python rST renderer path)", () => {
    test("FromText variants skip markup stripping but use the same tokenizer", () => {
      const text = Array(600).fill("word").join(" ");
      expect(calculateWordCountFromText(text)).toBe(600);
      expect(calculateReadingMinutesFromText(text)).toBe(3);
    });

    test("FromText counts mixed Latin + Han like the markdown variant", () => {
      const latin = Array(200).fill("word").join(" ");
      const han = "中".repeat(300);
      expect(calculateWordCountFromText(`${latin} ${han}`)).toBe(500);
      expect(calculateReadingMinutesFromText(`${latin} ${han}`)).toBe(2);
    });

    test("FromText agrees with the markdown variant on plain input", () => {
      const plain = "Hello world this is plain text 中文字符";
      expect(calculateWordCountFromText(plain)).toBe(calculateWordCount(plain));
    });
  });

  describe("getHeadings", () => {
    test("extracts H2 headings with slugified IDs", () => {
      const content = "## Hello World\n\nSome text\n\n## Another Section";
      const headings = getHeadings(content);
      expect(headings).toHaveLength(2);
      expect(headings[0]).toEqual({ id: "hello-world", text: "Hello World", level: 2 });
      expect(headings[1]).toEqual({ id: "another-section", text: "Another Section", level: 2 });
    });

    test("extracts H3 headings", () => {
      const content = "### Sub Section\n\nSome text";
      const headings = getHeadings(content);
      expect(headings).toHaveLength(1);
      expect(headings[0]).toEqual({ id: "sub-section", text: "Sub Section", level: 3 });
    });

    test("preserves document order for mixed H2/H3", () => {
      const content = "## First\n\n### Nested\n\n## Second";
      const headings = getHeadings(content);
      expect(headings).toHaveLength(3);
      expect(headings[0].level).toBe(2);
      expect(headings[1].level).toBe(3);
      expect(headings[2].level).toBe(2);
    });

    test("ignores H1 and H4+ headings", () => {
      const content = "# Title\n\n## Included\n\n#### Not Included\n\n##### Also Not";
      const headings = getHeadings(content);
      expect(headings).toHaveLength(1);
      expect(headings[0].text).toBe("Included");
    });

    test("handles Unicode headings", () => {
      const content = "## 核心特性\n\nContent\n\n## Résumé";
      const headings = getHeadings(content);
      expect(headings).toHaveLength(2);
      expect(headings[0].text).toBe("核心特性");
      expect(headings[0].id).toBeTruthy();
      expect(headings[1].text).toBe("Résumé");
    });

    test("returns empty array for no headings", () => {
      const content = "Just plain text with no headings at all.";
      const headings = getHeadings(content);
      expect(headings).toEqual([]);
    });

    test("ignores heading-like lines inside fenced code blocks", () => {
      const content = ["## Real", "", "```bash", "## not a heading", "```", "", "## Also Real"].join("\n");
      const headings = getHeadings(content);
      expect(headings.map((h) => h.text)).toEqual(["Real", "Also Real"]);
    });

    test("ignores heading-like lines inside tilde fences too", () => {
      const content = ["~~~bash", "## not a heading", "~~~", "", "## Setup"].join("\n");
      const headings = getHeadings(content);
      expect(headings).toHaveLength(1);
      expect(headings[0]).toEqual({ id: "setup", text: "Setup", level: 2 });
    });

    test("fenced duplicates do not burn slug dedup slots", () => {
      // A `## Setup` inside a fence must not claim the "setup" slug — the
      // rendered HTML gives the real heading id="setup", and the TOC must match.
      const content = ["```md", "## Setup", "```", "", "## Setup"].join("\n");
      const headings = getHeadings(content);
      expect(headings).toHaveLength(1);
      expect(headings[0].id).toBe("setup");
    });

    // The cases below pin heading ids to the RENDERED text:
    // the TOC anchor must equal the heading's id or the link goes nowhere.
    test("slugs the rendered text of inline markup, not the raw source", () => {
      expect(getHeadings("## [Link](http://x.com) text")[0]).toEqual({ id: "link-text", text: "Link text", level: 2 });
      expect(getHeadings("## Use `bun test` **now**")[0]).toEqual({ id: "use-bun-test-now", text: "Use bun test now", level: 2 });
      expect(getHeadings("## Logo ![alt](/x.png) here")[0].id).toBe("logo--here");
    });

    test("drops a closing ATX sequence", () => {
      expect(getHeadings("## Setup ##")[0]).toEqual({ id: "setup", text: "Setup", level: 2 });
    });

    test("raw HTML/JSX tags contribute no text", () => {
      expect(getHeadings("## Install <Badge /> now")[0].id).toBe("install--now");
      expect(getHeadings("## Hello <code>x</code>")[0].id).toBe("hello-x");
    });

    test("recognizes setext headings", () => {
      expect(getHeadings("Setup\n-----\n\nBody")[0]).toEqual({ id: "setup", text: "Setup", level: 2 });
    });

    test("ignores fences the regex could not see (indented, 4-backtick)", () => {
      const content = ["````md", "```", "## not a heading", "```", "````", "", "    ## indented code", "", "## Real"].join("\n");
      expect(getHeadings(content).map((h) => h.text)).toEqual(["Real"]);
    });

    test("H1 and H4+ headings claim slug slots like they do in the rendered page", () => {
      // Ids dedup across ALL levels: the h4 takes "foo", so the h2 is "foo-1".
      const headings = getHeadings("#### Foo\n\n## Foo\n\n# Bar\n\n### Bar");
      expect(headings.map((h) => h.id)).toEqual(["foo-1", "bar-1"]);
    });

    test("wikilinks keep their display text", () => {
      expect(getHeadings("## About [[some-note|My Note]]")[0].text).toBe("About My Note");
    });
  });

  describe("extractContentMetrics", () => {
    const content = "# Title\n\nIntro paragraph.\n\n## Section\n\nMore text here.";

    test("strips the leading H1 and derives excerpt + headings", () => {
      const m = extractContentMetrics(content);
      expect(m.contentWithoutH1.startsWith("# Title")).toBe(false);
      expect(m.contentWithoutH1).toContain("Intro paragraph.");
      expect(m.excerpt).toContain("Intro paragraph.");
      expect(m.headings.map((h) => h.text)).toEqual(["Section"]);
    });

    test("the stripped H1 does not claim a slug slot", () => {
      // The page renders contentWithoutH1, so its "## Title" gets id="title".
      const m = extractContentMetrics("# Title\n\n## Title\n\nBody");
      expect(m.headings).toEqual([{ id: "title", text: "Title", level: 2 }]);
    });

    test("includes reading time and word count by default", () => {
      const m = extractContentMetrics(content);
      expect(typeof m.readingMinutes).toBe("number");
      expect(m.readingMinutes).toBeGreaterThanOrEqual(1);
      expect(typeof m.wordCount).toBe("number");
    });

    test("omits counts when withCounts is false", () => {
      const m = extractContentMetrics(content, { withCounts: false });
      expect("readingMinutes" in m).toBe(false);
      expect("wordCount" in m).toBe(false);
      expect(m.headings.map((h) => h.text)).toEqual(["Section"]);
    });

    test("matches the inline pattern it replaced (byte-identical)", () => {
      const m = extractContentMetrics(content);
      const expectedStripped = content.replace(/^\s*#\s+[^\n]+/, "").trim();
      expect(m.contentWithoutH1).toBe(expectedStripped);
      expect(m.excerpt).toBe(generateExcerpt(expectedStripped));
      expect(m.headings).toEqual(getHeadings(content));
    });
  });
});
