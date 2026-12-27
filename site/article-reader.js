import https from "node:https";
import { lookup } from "node:dns/promises";
import ipaddr from "ipaddr.js";
import { parseHTML } from "linkedom";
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
export async function read(url, signal, hops = 0) {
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
            "User-Agent":
              "ApogeeWeb/1.0 (+https://github.com/gaurang-bhavsar/apogee-web)",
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
    if (size > 2500000) throw Error("too-large");
    chunks.push(chunk);
  }
  const body = Buffer.concat(chunks).toString("utf8");
  if (/^text\/plain\b/i.test(type)) return body;
  return extractArticle(body, url);
}
export function extractArticle(body, url) {
  const html = /<html[\s>]/i.test(body) ? body : "<html>" + body + "</html>";
  const { document: doc } = parseHTML(html);
  Object.defineProperties(doc, {
    baseURI: { value: url.href },
    documentURI: { value: url.href },
  });
  if (url.hostname.endsWith(".wikipedia.org")) {
    const article = [...doc.querySelectorAll(".mw-parser-output")].find(
      (node) => node.querySelector("p"),
    );
    if (article) {
      article
        .querySelectorAll(
          "table,figure,sup,.mw-editsection,.navbox,.hatnote,.reflist",
        )
        .forEach((node) => node.remove());
      const prose = [...article.querySelectorAll("p")]
        .map((p) => p.textContent.trim())
        .filter(Boolean)
        .join(" ");
      if (prose.length >= 40) return prose.replace(/\s+/g, " ");
    }
  }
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
  const fallback = (doc.querySelector("article, main") || doc.body).textContent;
  return (
    new Readability(doc, { maxElemsToParse: 30000 }).parse()?.textContent ||
    fallback
  )
    .replace(/\s+/g, " ")
    .trim();
}
