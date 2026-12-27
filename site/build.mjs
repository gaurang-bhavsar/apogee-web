import {
  cpSync as copy,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
mkdirSync("dist/vendor", { recursive: true });
for (const name of [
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
copy("index.html", "dist/extension.html");
copy("studio.html", "dist/index.html");
// The static Pages site serves the extension at index.html. The app serves
// Reading Studio there, so only the extension section links need rewriting.
for (const path of [
  "dist/docs/index.html",
  "dist/changelog.html",
  "dist/404.html",
]) {
  const html = readFileSync(path, "utf8");
  writeFileSync(
    path,
    html
      .replace('<base href="./" />', '<base href="/" />')
      .replace(/index\.html#(why|features)"/g, 'extension.html#$1"'),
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
copy("speech-worker.js", "dist/speech-worker.js");
copy("reader.js", "dist/reader.js");
copy("node_modules/kokoro-js/dist/kokoro.web.js", "dist/vendor/kokoro.js");
copy("node_modules/kokoro-js/LICENSE", "dist/vendor/kokoro-LICENSE.txt");
