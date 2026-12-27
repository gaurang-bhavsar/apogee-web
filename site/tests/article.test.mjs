import test, { before, after } from "node:test";
import { once } from "node:events";
import assert from "node:assert/strict";
import { server } from "../server.mjs";
import { extractArticle } from "../article-reader.js";

let base;
before(async () => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  base = "http://127.0.0.1:" + server.address().port;
});
after(() => server.close());

test("article extraction preserves paragraphs, links, and inline emphasis", () => {
  const text = extractArticle(
    '<body><nav>Menu</nav><article><p>They saved <b>four</b> hours.</p><p>Read the <a href="/">study</a>.</p></article><footer>Terms</footer></body>',
    new URL("https://example.org"),
  );
  assert.equal(text, "They saved four hours. Read the study.");
});
test("the local server redirects the docs directory and keeps its query", async () => {
  const response = await fetch(base + "/docs?q=test", { redirect: "manual" });
  assert.equal(response.status, 308);
  assert.equal(response.headers.get("location"), "/docs/?q=test");
});
test("missing routes return a 404 document", async () => {
  const response = await fetch(base + "/missing/path");
  assert.equal(response.status, 404);
  assert.match(response.headers.get("content-type"), /text\/html/);
  assert.match(await response.text(), /Page not found/);
});
for (const [name, method, type, body, code] of [
  ["wrong method", "GET", "application/json", undefined, 405],
  ["wrong media type", "POST", "text/plain", "{}", 415],
  ["malformed JSON", "POST", "application/json", "{", 422],
  ["missing article", "POST", "application/json", "{}", 422],
  ["non-string URL", "POST", "application/json", '{"url":[]}', 422],
  [
    "HTTP article",
    "POST",
    "application/json",
    '{"url":"http://example.org"}',
    422,
  ],
]) {
  test("article endpoint handles " + name, async () => {
    const response = await fetch(base + "/api/article", {
      method,
      headers: { "Content-Type": type },
      body,
    });
    assert.equal(response.status, code);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert((await response.json()).error);
  });
}

test("Wikipedia extraction skips empty headers, metadata and footnote numbers", () => {
  const body =
    '<div class="mw-parser-output"></div><div class="mw-parser-output"><table><tr><td><p>Flag</p></td></tr></table><p>Nice is a city on the French Riviera.<sup>[12]</sup></p><p>It lies on the Mediterranean coast.</p></div>';
  assert.equal(
    extractArticle(body, new URL("https://en.wikipedia.org/wiki/Nice")),
    "Nice is a city on the French Riviera. It lies on the Mediterranean coast.",
  );
});
