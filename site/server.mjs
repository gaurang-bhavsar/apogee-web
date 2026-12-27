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
  png: "image/png",
  woff2: "font/woff2",
  wasm: "application/wasm",
};
const root = path.resolve("dist");
http
  .createServer(async (req, res) => {
    try {
      const route = new URL(req.url, "http://localhost").pathname;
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
      res.writeHead(404).end();
    }
  })
  .listen(Number(process.env.PORT || 4174), "127.0.0.1");
