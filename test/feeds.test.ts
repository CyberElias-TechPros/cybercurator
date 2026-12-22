// Feed autodiscovery + view-counter helpers (pure functions in utils.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import { BROWSER_USER_AGENT, findFeedLink, honestUserAgent, looksLikeHtml, isBotUserAgent } from "../src/lib/utils.ts";

test("findFeedLink finds an RSS alternate link", () => {
  const html = `<html><head><title>x</title><link rel="alternate" type="application/rss+xml" title="Feed" href="https://example.com/feed.xml"></head></html>`;
  assert.equal(findFeedLink(html), "https://example.com/feed.xml");
});

test("findFeedLink prefers RSS over Atom regardless of order", () => {
  const html = `
    <link type="application/atom+xml" rel="alternate" href="/atom.xml">
    <link href="/rss.xml" type="application/rss+xml" rel="alternate">`;
  assert.equal(findFeedLink(html), "/rss.xml");
});

test("findFeedLink falls back to Atom, then JSON Feed", () => {
  assert.equal(findFeedLink(`<link rel="alternate" type="application/atom+xml" href="/a">`), "/a");
  assert.equal(findFeedLink(`<link rel="alternate" type="application/feed+json" href="/f.json">`), "/f.json");
});

test("findFeedLink ignores non-alternate links and pages without feeds", () => {
  assert.equal(findFeedLink(`<link rel="stylesheet" href="/s.css">`), null);
  assert.equal(findFeedLink(`<p>hello</p>`), null);
  assert.equal(findFeedLink(``), null);
});

test("looksLikeHtml distinguishes pages from feed XML", () => {
  assert.equal(looksLikeHtml(`<!DOCTYPE html><html><head></head></html>`), true);
  assert.equal(looksLikeHtml(`<HTML lang="en">`), true);
  assert.equal(looksLikeHtml(`<?xml version="1.0"?><rss version="2.0"></rss>`), false);
  assert.equal(looksLikeHtml(`<feed xmlns="http://www.w3.org/2005/Atom"></feed>`), false);
});

test("isBotUserAgent flags crawlers, passes browsers", () => {
  assert.equal(isBotUserAgent("Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"), true);
  assert.equal(isBotUserAgent("facebookexternalhit/1.1"), true);
  assert.equal(isBotUserAgent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0 Safari/537.36"), false);
  assert.equal(isBotUserAgent(""), false);
});

test("honestUserAgent identifies the site (no crawler impersonation)", () => {
  const ua = honestUserAgent();
  assert.ok(ua.startsWith("APKVault/1.0 (+http"), ua);
  assert.ok(!/googlebot|bingbot/i.test(ua), ua);
});

test("BROWSER_USER_AGENT is a desktop Chrome string", () => {
  assert.ok(BROWSER_USER_AGENT.includes("Chrome/"));
  assert.ok(!/bot/i.test(BROWSER_USER_AGENT));
});
