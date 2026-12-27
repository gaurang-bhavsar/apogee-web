import assert from "node:assert/strict";
import test from "node:test";
import { once } from "node:events";
import { server } from "../server.mjs";
const request = globalThis.fetch;
const headers = { "X-Apogee-Paper": "GW150914" };
const result = {
  discovery: "A merger",
  evidence: "Two detectors",
  impact: "Direct detection",
};

test("optional paper explanation", async (t) => {
  const old = process.env.GROQ_API_KEY;
  delete process.env.GROQ_API_KEY;
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    if (old === undefined) delete process.env.GROQ_API_KEY;
    else process.env.GROQ_API_KEY = old;
    server.close();
  });
  const url = "http://127.0.0.1:" + server.address().port + "/api/explain";
  const post = (opts = {}) =>
    request(url, { method: "POST", headers, ...opts });
  let reply;
  const provider = t.mock.method(
    globalThis,
    "fetch",
    async (endpoint, options) => {
      assert.equal(endpoint, "https://api.groq.com/openai/v1/chat/completions");
      assert.equal(options.headers.Authorization, "Bearer test-only");
      assert.match(options.body, /GW150914/);
      return reply;
    },
  );
  const completion = (data) =>
    Response.json({
      choices: [{ message: { content: JSON.stringify(data) } }],
    });
  await t.test("no key means no provider requests", async () => {
    assert.deepEqual(await (await request(url)).json(), { enabled: false });
    assert.equal((await post()).status, 503);
  });
  process.env.GROQ_API_KEY = "test-only";
  await t.test("only the fixed operation is allowed", async () => {
    assert.deepEqual(await (await request(url)).json(), { enabled: true });
    assert.equal((await post({ method: "PUT" })).status, 405);
    assert.equal((await post({ headers: {} })).status, 400);
    assert.equal((await post({ body: "private input" })).status, 400);
    assert.equal(provider.mock.callCount(), 0);
  });
  await t.test(
    "provider failures and incomplete output are not cached or exposed",
    async () => {
      for (reply of [
        new Response("secret", { status: 401 }),
        completion({ ...result, evidence: " " }),
        completion(null),
      ]) {
        const res = await post();
        assert.equal(res.status, 502);
        assert.deepEqual(await res.json(), {});
      }
    },
  );
  await t.test(
    "concurrent and repeat requests share a validated result",
    async () => {
      const before = provider.mock.callCount();
      reply = completion({ ...result, extra: "ignored" });
      const responses = await Promise.all([post(), post()]);
      responses.push(await post());
      for (const res of responses) assert.deepEqual(await res.json(), result);
      assert.equal(provider.mock.callCount(), before + 1);
    },
  );
});
