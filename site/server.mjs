import explain from "./api/explain.js";
import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import article from "./api/article.js";
const types = {
  html: "text/html; charset=utf-8",
  js: "text/javascript",
  mjs: "text/javascript",
  css: "text/css",
  svg: "image/svg+xml",
  pdf: "application/pdf",
  png: "image/png",
  webp: "image/webp",
  woff2: "font/woff2",
  wasm: "application/wasm",
};
const root = path.join(import.meta.dirname, "dist");
export const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    const route = url.pathname;
    if (route === "/docs") {
      res.writeHead(308, { Location: "/docs/" + url.search }).end();
      return;
    }
    if (route === "/api/explain") return explain(req, res);
    if (route === "/api/article") return article(req, res);
    const file = path.resolve(
      root,
      "." +
        decodeURIComponent(route) +
        (route.endsWith("/") ? "index.html" : ""),
    );
    if (!file.startsWith(root + path.sep)) throw Error();
    const data = await readFile(file);
    res.setHeader(
      "Content-Type",
      types[file.split(".").pop()] || "application/octet-stream",
    );
    res.end(data);
  } catch {
    const page = await readFile(path.join(root, "404.html")).catch(
      () => "Page not found",
    );
    res.writeHead(404, { "Content-Type": types.html }).end(page);
  }
});
if (import.meta.main)
  server.listen(Number(process.env.PORT || 4174), "127.0.0.1", function () {
    console.log(
      "Apogee Web is ready at http://127.0.0.1:" + this.address().port,
    );
  });
