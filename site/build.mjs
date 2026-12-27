import { cpSync as copy, mkdirSync } from "node:fs";
mkdirSync("dist/vendor", { recursive: true });
for (const name of [
  "docs",
  "assets",
  "fonts",
  "style.css",
  "app.js",
  "changelog.html",
  "robots.txt",
  "404.html",
  "studio.css",
  "studio.js",
  "rank.js",
  "model.js",
])
  copy(name, "dist/" + name, { recursive: true });
copy("index.html", "dist/extension.html");
copy("studio.html", "dist/index.html");
for (const file of ["pdf.min.mjs", "pdf.worker.min.mjs"])
  copy("node_modules/pdfjs-dist/build/" + file, "dist/vendor/" + file);
for (const dir of ["cmaps", "standard_fonts", "wasm"])
  copy("node_modules/pdfjs-dist/" + dir, "dist/vendor/" + dir, {
    recursive: true,
  });
copy(
  "node_modules/@huggingface/transformers/dist/transformers.min.js",
  "dist/vendor/transformers.js",
);
for (const ext of ["mjs", "wasm"]) {
  const file = "ort-wasm-simd-threaded.asyncify." + ext;
  copy("node_modules/onnxruntime-web/dist/" + file, "dist/vendor/" + file);
}
for (const [pkg, name] of [
  ["pdfjs-dist", "LICENSE"],
  ["@huggingface/transformers", "LICENSE"],
])
  copy(
    "node_modules/" + pkg + "/" + name,
    "dist/vendor/" + pkg.split("/").pop() + "-LICENSE.txt",
  );

copy("onnx-LICENSE.txt", "dist/vendor/onnx-LICENSE.txt");
copy("LICENSE", "dist/LICENSE.txt");
