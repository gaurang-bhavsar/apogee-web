import { excerpts } from "../paper.js";

const fields = ["discovery", "evidence", "impact"];
const source = [0, 1, 3, 15, 20, 31, 43, 58, 63, 64, 66]
  .map((i) => excerpts[i][1])
  .join("\n");
let pending,
  expires = 0,
  retryAt = 0;

async function explain(key) {
  const response = await fetch(
    "https://api.groq.com/openai/v1/chat/completions",
    {
      method: "POST",
      signal: AbortSignal.timeout(15000),
      headers: {
        Authorization: "Bearer " + key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "openai/gpt-oss-20b",
        reasoning_effort: "low",
        max_completion_tokens: 1200,
        messages: [
          {
            role: "user",
            content:
              "Explain this paper to a general reader using only these excerpts. Give one short sentence each for the discovery, the evidence and why it matters. Avoid jargon.\n" +
              source,
          },
        ],
        response_format: {
          type: "json_schema",
          json_schema: {
            name: "paper_explanation",
            strict: true,
            schema: {
              type: "object",
              additionalProperties: false,
              required: fields,
              properties: Object.fromEntries(
                fields.map((k) => [k, { type: "string" }]),
              ),
            },
          },
        },
      }),
    },
  );
  if (response.status === 429) retryAt = Date.now() + 60000;
  if (!response.ok) throw Error();
  const data = JSON.parse((await response.json()).choices[0].message.content);
  return Object.fromEntries(
    fields.map((k) => {
      const value = data[k];
      if (typeof value !== "string" || !value.trim() || value.length > 600)
        throw Error();
      return [k, value.trim()];
    }),
  );
}

export default async function handler(req, res) {
  const key = process.env.GROQ_API_KEY?.trim();
  const send = (code, data = {}) =>
    res
      .writeHead(code, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      })
      .end(JSON.stringify(data));
  if (req.method === "GET") return send(200, { enabled: Boolean(key) });
  if (req.method !== "POST") return send(405);
  if (!key) return send(503);
  // Require a same-origin browser request. No user input enters the prompt.
  if (
    req.headers["x-apogee-paper"] !== "GW150914" ||
    Number(req.headers["content-length"] || 0) !== 0 ||
    req.headers["transfer-encoding"]
  )
    return send(400);
  if (Date.now() < retryAt) return send(429);
  try {
    if (!pending || Date.now() >= expires) {
      expires = Date.now() + 3600000;
      pending = explain(key);
    }
    return send(200, await pending);
  } catch {
    pending = undefined;
    return send(Date.now() < retryAt ? 429 : 502);
  }
}
