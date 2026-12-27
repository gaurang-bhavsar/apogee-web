import {
  cpSync as copy,
  mkdirSync,
  rmSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
mkdirSync("dist/vendor", { recursive: true });
for (const name of [
  "index.html",
  "home.css",
  "home.js",
  "studio.html",
  "docs",
  "assets",
  "fonts",
  "style.css",
  "theme.js",
  "theme.css",
  "app.js",
  "changelog.html",
  "robots.txt",
  "404.html",
  "studio.css",
  "studio.js",
  "wikipedia.js",
  "paper.js",
  "rank.js",
  "model.js",
])
  copy(name, "dist/" + name, { recursive: true });
// Remove the retired landing page from existing build directories.
rmSync("dist/extension.html", { force: true });
if (!process.argv.includes("--pages")) {
  const html = readFileSync("dist/404.html", "utf8");
  writeFileSync(
    "dist/404.html",
    html.replace('<base href="./" />', '<base href="/" />'),
  );
}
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
copy("node_modules/gsap/dist/gsap.min.js", "dist/vendor/gsap.min.js");
copy("orbit.js", "dist/orbit.js");
copy("reader.js", "dist/reader.js");
