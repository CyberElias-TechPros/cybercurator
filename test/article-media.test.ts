import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildFiguresHtml,
  embedFigures,
  extractImageRefs,
  filterUsableRefs,
  hasInlineImage,
  salvageOgImage,
  splitFigureTags,
} from "../src/lib/article-media.ts";

describe("extractImageRefs", () => {
  it("extracts src+alt in document order and dedupes", () => {
    const html = `<p>x</p><img src="https://a.example/1.jpg" alt="One"><img src='https://a.example/2.png' alt='Two'><img src="https://a.example/1.jpg" alt="dup">`;
    const refs = extractImageRefs(html);
    assert.equal(refs.length, 2);
    assert.deepEqual(refs[0], { src: "https://a.example/1.jpg", alt: "One" });
    assert.deepEqual(refs[1], { src: "https://a.example/2.png", alt: "Two" });
  });

  it("falls back to data-src for lazy placeholders and data URIs", () => {
    const html = `<img src="https://a.example/placeholder.gif" data-src="https://a.example/real.jpg" alt="R"><img src="data:image/png;base64,AAAA" data-src="https://a.example/real2.jpg">`;
    const refs = extractImageRefs(html);
    assert.deepEqual(refs.map((r) => r.src), ["https://a.example/real.jpg", "https://a.example/real2.jpg"]);
  });

  it("skips 1x1 tracking pixels and bare data URIs", () => {
    const html = `<img src="https://a.example/t.gif" width="1" height="1"><img src="data:image/gif;base64,R0lGOD"><img src="https://a.example/ok.jpg">`;
    const refs = extractImageRefs(html);
    assert.deepEqual(refs.map((r) => r.src), ["https://a.example/ok.jpg"]);
  });

  it("decodes entities in alt text and caps length", () => {
    const html = `<img src="https://a.example/x.jpg" alt="Fish &amp; Chips &quot;best&quot;">`;
    assert.equal(extractImageRefs(html)[0].alt, 'Fish & Chips "best"');
  });

  it("respects the limit", () => {
    const html = Array.from({ length: 20 }, (_, i) => `<img src="https://a.example/${i}.jpg">`).join("");
    assert.equal(extractImageRefs(html, 3).length, 3);
    assert.equal(extractImageRefs(html).length, 8);
  });

  it("returns [] for empty/markup-free input", () => {
    assert.deepEqual(extractImageRefs(""), []);
    assert.deepEqual(extractImageRefs("<p>no images</p>"), []);
  });
});

describe("filterUsableRefs", () => {
  it("keeps absolute and protocol-relative URLs without a source", () => {
    const refs = [
      { src: "https://a.example/1.jpg", alt: "" },
      { src: "//cdn.example/2.jpg", alt: "" },
      { src: "/relative/3.jpg", alt: "" },
      { src: "images/4.jpg", alt: "" },
    ];
    const kept = filterUsableRefs(refs, null).map((r) => r.src);
    assert.deepEqual(kept, ["https://a.example/1.jpg", "//cdn.example/2.jpg"]);
  });

  it("keeps relative refs when a source URL is available to resolve against", () => {
    const refs = [{ src: "/relative/3.jpg", alt: "" }];
    assert.equal(filterUsableRefs(refs, "https://site.example/post/").length, 1);
  });
});

describe("buildFiguresHtml", () => {
  it("escapes quotes and ampersands in attributes", () => {
    const html = buildFiguresHtml([{ src: "https://a.example/x.jpg?a=1&b=2", alt: 'A "quoted" <alt>' }]);
    assert.match(html, /<figure><img src="https:\/\/a\.example\/x\.jpg\?a=1&amp;b=2" alt="A &quot;quoted&quot; &lt;alt&gt;" loading="lazy"><\/figure>/);
  });
});

describe("splitFigureTags", () => {
  it("splits figure blocks back out of localized html", () => {
    const html = `<figure><img src="https://r2.example/1.jpg"></figure>\n<figure class="x"><img src="https://r2.example/2.jpg"></figure>`;
    assert.equal(splitFigureTags(html).length, 2);
    assert.deepEqual(splitFigureTags(""), []);
  });
});

describe("embedFigures", () => {
  const body = `<p>One.</p><p>Two.</p><p>Three.</p><p>Four.</p>`;
  const f = (n: number) => `<figure><img src="https://r2.example/${n}.jpg"></figure>`;

  it("places first image after para 1, second mid-body, rest at end", () => {
    const out = embedFigures(body, [f(1), f(2), f(3)]);
    const idx = (s: string) => out.indexOf(s);
    assert.ok(idx("<p>One.</p>") < idx(f(1)) && idx(f(1)) < idx("<p>Two.</p>"), "first after para 1");
    assert.ok(idx("<p>Two.</p>") < idx(f(2)) && idx(f(2)) < idx("<p>Four.</p>"), "second mid-body");
    assert.ok(idx(f(3)) > idx("<p>Four.</p>"), "rest at end");
  });

  it("inserts before an existing source-credit paragraph", () => {
    const withCredit = `${body}<p class="source-credit">Source: x</p>`;
    const out = embedFigures(withCredit, [f(9)]);
    assert.ok(out.indexOf(f(9)) < out.indexOf("source-credit"), "figure before credit");
  });

  it("appends all figures when the body has no paragraphs", () => {
    const out = embedFigures("plain text body", [f(1), f(2)]);
    assert.ok(out.startsWith("plain text body"));
    assert.ok(out.indexOf(f(1)) > out.indexOf("plain text body") && out.indexOf(f(1)) < out.indexOf(f(2)));
  });

  it("returns the body unchanged when there are no figures", () => {
    assert.equal(embedFigures(body, []), body);
  });
});

describe("salvageOgImage", () => {
  const page = "https://site.example/news/story";

  it("reads og:image in either attribute order", () => {
    assert.equal(
      salvageOgImage('<meta property="og:image" content="https://cdn.example/hero.jpg">', page),
      "https://cdn.example/hero.jpg"
    );
    assert.equal(
      salvageOgImage('<meta content="https://cdn.example/hero2.jpg" property="og:image">', page),
      "https://cdn.example/hero2.jpg"
    );
  });

  it("falls back to twitter:image and decodes entities", () => {
    assert.equal(
      salvageOgImage('<meta name="twitter:image" content="https://cdn.example/t.jpg?a=1&amp;b=2">', page),
      "https://cdn.example/t.jpg?a=1&b=2"
    );
  });

  it("resolves relative URLs against the page URL", () => {
    assert.equal(
      salvageOgImage('<meta property="og:image" content="/img/hero.jpg">', page),
      "https://site.example/img/hero.jpg"
    );
  });

  it("returns null when no usable meta image exists", () => {
    assert.equal(salvageOgImage("<html><head><title>x</title></head></html>", page), null);
    assert.equal(salvageOgImage("", page), null);
  });
});

describe("hasInlineImage", () => {
  it("detects img tags case-insensitively", () => {
    assert.equal(hasInlineImage('<p><IMG src="x.jpg"></p>'), true);
    assert.equal(hasInlineImage("<p>none</p>"), false);
    assert.equal(hasInlineImage(null), false);
    assert.equal(hasInlineImage(undefined), false);
  });
});
