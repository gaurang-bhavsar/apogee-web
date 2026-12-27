import test from "node:test";
import assert from "node:assert/strict";
import { publicAddress, validate } from "../article-reader.js";
import { highlights, excerpts } from "../paper.js";
import { pick, split, segments, prepareSource, summarySize } from "../rank.js";

test("article reader only accepts public HTTPS destinations", () => {
  for (const url of [
    "file:///data",
    "http://localhost",
    "https://example.org:8888",
    "https://u:p@example.com",
  ])
    assert.throws(() => validate(url));
  for (const address of [
    "127.0.0.1",
    "10.1.1.1",
    "169.254.169.254",
    "::1",
    "::ffff:192.168.0.1",
    "100.64.1.1",
    "0.0.0.0",
  ])
    assert.equal(publicAddress(address), false);
  assert.equal(validate("https://example.com/article").hostname, "example.com");
  assert(publicAddress("8.8.8.8"));
});
test("semantic ranking follows query meaning and preserves document order", () => {
  const lines = split(
    "Birds fly high. Trees grow tall. Fruit grows on branches.",
  );
  const vectors = [
    [1, 0],
    [0, 1],
    [0, 1],
  ];
  assert.deepEqual(pick(lines, vectors, 2), [1, 2]);
  assert.deepEqual(pick(lines, vectors, 1, "Which animals soar?", [1, 0]), [0]);
});
test("offline matching and missing evidence", () => {
  const lines = split(
    "Libraries lend equipment. Repair clinics run on Saturdays.",
  );
  assert.deepEqual(pick(lines, null, 2, "When are repair clinics?"), [1]);
  assert.deepEqual(pick(lines, null, 2, "How many buses?"), []);
  assert.equal(pick(lines, null, 1).length, 1);
});

test("comparison retains duplicates without changing ranking inputs", () => {
  const text = "A sentence. Another sentence. A sentence.";
  assert.deepEqual(segments(text), [
    "A sentence.",
    "Another sentence.",
    "A sentence.",
  ]);
  assert.deepEqual(split(text), ["A sentence.", "Another sentence."]);
});
test("paper highlights vary while preserving evidence and the discovery", () => {
  for (const count of [3, 5, 8]) {
    for (let edition = 0; edition < 12; edition++) {
      const selected = highlights(count, edition);
      assert.equal(new Set(selected).size, count);
      assert.deepEqual(
        selected,
        [...selected].sort((a, b) => a - b),
      );
      assert.notDeepEqual(selected, highlights(count, edition + 1));
      assert(selected.every((i) => excerpts[i][0] >= 1 && excerpts[i][0] <= 8));
      assert.match(excerpts[selected.at(-1)][1], /first direct detection/);
    }
  }
});

test("notes remain distinct even without a period", () => {
  assert.deepEqual(segments("First line\r\nSecond line\n\nThird line"), [
    "First line",
    "Second line",
    "Third line",
  ]);
});
test("source boundaries and unreadable input", () => {
  for (const invalid of [
    "",
    " ".repeat(60),
    "x".repeat(39),
    "!".repeat(50),
    "x".repeat(120001),
  ])
    assert.throws(() => prepareSource(invalid), /readable text/);
  for (const size of [40, 120000])
    assert.equal(
      prepareSource("山".repeat(size)).original.join("").length,
      size,
    );
});
test("the sentence limit counts all copies before deduplication", () => {
  const repeated = "A repeated sentence. ";
  const { original, lines } = prepareSource(repeated.repeat(1000));
  assert.equal(original.length, 1000);
  assert.equal(lines.length, 1);
  assert.throws(() => prepareSource(repeated.repeat(1001)), /1,000/);
});
test("length options retain fewer sentences than the source when possible", () => {
  assert.equal(summarySize(0, 3), 0);
  assert.equal(summarySize(1, 3), 1);
  assert.equal(summarySize(2, 8), 1);
  assert.deepEqual(
    [3, 5, 8].map((size) => summarySize(7, size)),
    [3, 4, 6],
  );
  assert.deepEqual(
    [3, 5, 8].map((size) => summarySize(1000, size)),
    [3, 5, 8],
  );
});
test("offline questions match short technical terms and ignore empty inputs", () => {
  assert.deepEqual(
    pick(
      ["AI improves forecasts.", "Costs are falling."],
      null,
      2,
      "What is AI?",
    ),
    [0],
  );
  assert.deepEqual(pick([], [], 3), []);
  assert.deepEqual(pick(["Apogee works."], null, 1, "What is it?"), []);
});

test("author lists stay intact and do not crowd out paper findings", () => {
  const names = "B. P. Abbott, J. A. Adams, M. J. Jones, T. Brown.";
  const finding = "Both detectors independently recorded the same signal.";
  const lines = segments(names + " " + finding);
  assert.deepEqual(lines, [names, finding]);
  assert.deepEqual(pick(lines, null, 1), [1]);
});
