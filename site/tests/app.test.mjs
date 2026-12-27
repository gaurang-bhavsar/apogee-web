import test from "node:test";
import assert from "node:assert/strict";
import { publicAddress, validate } from "../api/article.js";
import { pick, split } from "../rank.js";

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
