import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { sanitizeHtml } from "../src/lib/utils.ts";

describe("sanitizeHtml", () => {
  it("drops script elements with their contents", () => {
    const out = sanitizeHtml("<p>hi</p><script>alert(1)</script>");
    assert.ok(!out.includes("alert"));
    assert.ok(out.includes("<p>hi</p>"));
  });

  it("drops svg (incl. onload handlers) entirely", () => {
    const out = sanitizeHtml('<svg onload=alert(1)><circle/></svg><p>ok</p>');
    assert.ok(!out.includes("svg"));
    assert.ok(!out.includes("onload"));
    assert.ok(out.includes("<p>ok</p>"));
  });

  it("strips event-handler attributes but keeps safe src", () => {
    const out = sanitizeHtml('<img src="https://e.com/a.jpg" onerror="alert(1)">');
    assert.ok(!out.includes("onerror"));
    assert.ok(out.includes("https://e.com/a.jpg"));
  });

  it("strips javascript: hrefs, including entity-obfuscated ones", () => {
    assert.ok(!sanitizeHtml('<a href="javascript:alert(1)">x</a>').includes("javascript:"));
    assert.ok(!sanitizeHtml('<a href="&#106;avascript:alert(1)">x</a>').includes("avascript:"));
  });

  it("rejects protocol-relative and svg data URLs", () => {
    assert.ok(!sanitizeHtml('<a href="//evil.example/x">y</a>').includes("evil.example"));
    assert.ok(!sanitizeHtml('<img src="data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=">').includes("data:image/svg"));
  });

  it("keeps raster data URLs and single-quoted attributes (escaped)", () => {
    assert.ok(sanitizeHtml('<img src="data:image/png;base64,iVBORw0KGgo=">').includes("data:image/png"));
    const out = sanitizeHtml(`<img src='https://e.com/a.jpg' alt='a"b'>`);
    assert.ok(out.includes("https://e.com/a.jpg"));
    assert.ok(!out.includes('alt="a"b"'));
  });

  it("drops iframes with contents and unclosed scripts to EOF", () => {
    assert.ok(!sanitizeHtml('<iframe src="https://evil.example">inner</iframe><p>after</p>').includes("evil.example"));
    const out = sanitizeHtml("<p>a</p><script>never closed");
    assert.ok(out.includes("<p>a</p>") && !out.includes("never"));
  });

  it("demotes h1, keeps source-credit class only, escapes stray <", () => {
    assert.ok(sanitizeHtml("<h1>Title</h1>").includes("<h2>Title</h2>"));
    const out = sanitizeHtml('<p class="source-credit evil">S</p>');
    assert.ok(out.includes('class="source-credit"') && !out.includes("evil"));
    assert.ok(sanitizeHtml("1 < 2").includes("&lt;"));
  });

  it("filters rel tokens and target values", () => {
    const out = sanitizeHtml('<a href="https://e.com" target="_blank" rel="noopener evil">x</a>');
    assert.ok(out.includes('target="_blank"'));
    assert.ok(out.includes("noopener"));
    assert.ok(!out.includes("evil"));
  });
});

describe("sanitizeHtml responsive images", () => {
  it("preserves srcset and sizes on images (pipeline-generated variants)", () => {
    const out = sanitizeHtml(
      '<img src="/media/a.jpg" srcset="/media/a-640.webp 640w, /media/a-1280.webp 1280w" sizes="(max-width: 768px) 100vw, 768px" loading="lazy" alt="x">'
    );
    assert.ok(out.includes('srcset="/media/a-640.webp 640w, /media/a-1280.webp 1280w"'), out);
    assert.ok(out.includes('sizes="(max-width: 768px) 100vw, 768px"'), out);
  });
});
