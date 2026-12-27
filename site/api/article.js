export default async function article(req, res) {
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    res.statusCode = 405;
    return res.end(JSON.stringify({ error: "Use POST." }));
  }
  if (
    req.headers["content-type"]?.split(";")[0].trim().toLowerCase() !==
    "application/json"
  ) {
    res.statusCode = 415;
    return res.end(JSON.stringify({ error: "Send a JSON request." }));
  }
  let reader;
  try {
    reader = await import("../article-reader.js");
  } catch (error) {
    console.error("Article reader failed to load", error);
    res.statusCode = 503;
    return res.end(JSON.stringify({ error: "Article reader unavailable." }));
  }
  try {
    const body = req.body ?? JSON.parse(await collect(req));
    const { read, validate } = reader;
    const text = (
      await read(validate(body.url), AbortSignal.timeout(12000))
    ).trim();
    if (text.length > 120000) throw Error("too-large");
    if (text.length < 40) throw Error();
    res.end(JSON.stringify({ text }));
  } catch (error) {
    if (error.message === "too-large") {
      res.statusCode = 413;
      return res.end(
        JSON.stringify({
          error: "Article too large. Paste a shorter section.",
        }),
      );
    }
    if (error.name === "AbortError") {
      res.statusCode = 504;
      return res.end(JSON.stringify({ error: "Article timed out." }));
    }
    res.statusCode = 422;
    res.end(
      JSON.stringify({
        error:
          "Could not read this page. Use a public HTTPS article or paste the text instead.",
      }),
    );
  }
}
async function collect(req) {
  let data = "";
  req.setEncoding("utf8");
  for await (const part of req) {
    data += part;
    if (data.length > 4096) throw Error();
  }
  return data;
}
