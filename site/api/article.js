import https from "node:https";
import { lookup } from "node:dns/promises";
import ipaddr from "ipaddr.js";
import { JSDOM } from "jsdom";
import { Readability } from "@mozilla/readability";

export function validate(raw) {
  if (typeof raw !== "string") throw Error();
  const u = new URL(raw);
  if (
    u.protocol !== "https:" ||
    u.port ||
    u.username ||
    u.password ||
    raw.length > 2048
  )
    throw Error();
  return u;
}
export function publicAddress(address) {
  return ipaddr.process(address).range() === "unicast";
}
async function read(url, signal, hops = 0) {
  if (hops > 4) throw Error();
  const name = url.hostname.replace(/^\[|\]$/g, "");
  const records = await lookup(name, { all: true, family: 4 });
  if (!records.length || records.some((r) => !publicAddress(r.address)))
    throw Error();
  // Pin the checked address for this request. Re-check every redirect.
  const response = await new Promise((resolve, reject) => {
    https
      .get(
        url,
        {
          agent: false,
          signal,
          family: 4,
          lookup: (_host, _opts, cb) => cb(null, records[0].address, 4),
          headers: {
            "User-Agent": "ApogeeWeb/1.0",
            Accept: "text/html, text/plain",
          },
        },
        resolve,
      )
      .on("error", reject);
  });
  const type = response.headers["content-type"] || "";
  if (
    response.statusCode >= 300 &&
    response.statusCode < 400 &&
    response.headers.location
  ) {
    response.destroy();
    return read(
      validate(new URL(response.headers.location, url).href),
      signal,
      hops + 1,
    );
  }
  if (response.statusCode !== 200 || !/^text\/(html|plain)\b/i.test(type)) {
    response.destroy();
    throw Error();
  }
  let size = 0;
  const chunks = [];
  for await (const chunk of response) {
    size += chunk.length;
    if (size > 2500000) throw Error();
    chunks.push(chunk);
  }
  const body = Buffer.concat(chunks).toString("utf8");
  if (/^text\/plain\b/i.test(type)) return body;
  return extractArticle(body, url);
}
export function extractArticle(body, url) {
  const dom = new JSDOM(body, { url: url.href });
  try {
    const doc = dom.window.document;
    doc
      .querySelectorAll("script,style,template,noscript,nav,footer,form,iframe")
      .forEach((el) => el.remove());
    // DOM textContent joins adjacent block elements without spaces. Preserve
    // boundaries while leaving inline emphasis and links in their sentences.
    for (const node of doc.querySelectorAll(
      "p, div, li, h1, h2, h3, h4, h5, h6, blockquote, br, tr, td, section",
    )) {
      node.after(" ");
    }
    const fallback = (doc.querySelector("article, main") || doc.body)
      .textContent;
    return (
      new Readability(doc, { maxElemsToParse: 30000 }).parse()?.textContent ||
      fallback
    )
      .replace(/\s+/g, " ")
      .trim();
  } finally {
    dom.window.close();
  }
}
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
  try {
    const body = req.body ?? JSON.parse(await collect(req));
    const text = (
      await read(validate(body.url), AbortSignal.timeout(12000))
    ).trim();
    if (text.length < 40 || text.length > 120000) throw Error();
    res.end(JSON.stringify({ text }));
  } catch {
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
