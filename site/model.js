import { pipeline, env } from "./vendor/transformers.js";
env.allowLocalModels = false;
env.backends.onnx.wasm.numThreads = 1;
const path = (ext) =>
  new URL("./vendor/ort-wasm-simd-threaded.asyncify." + ext, import.meta.url)
    .href;
env.backends.onnx.wasm.wasmPaths = { mjs: path("mjs"), wasm: path("wasm") };
let encoder;
self.onmessage = async ({ data }) => {
  try {
    let lastPercent = -1;
    encoder ??= await pipeline(
      "feature-extraction",
      "Xenova/all-MiniLM-L6-v2",
      {
        dtype: "q8",
        device: "wasm",
        progress_callback({ status, file, progress }) {
          if (
            status !== "progress" ||
            !file?.endsWith(".onnx") ||
            !Number.isFinite(progress)
          )
            return;
          const percent = Math.min(100, Math.floor(progress));
          if (percent <= lastPercent) return;
          lastPercent = percent;
          self.postMessage({
            stage: percent === 100 ? "Preparing AI" : "Loading AI",
            progress: percent === 100 ? null : percent,
          });
        },
      },
    );
    self.postMessage({ stage: "Analyzing", progress: 0 });
    const vectors = [];
    for (let i = 0; i < data.length; i += 10) {
      const tensor = await encoder(data.slice(i, i + 10), {
        pooling: "mean",
        normalize: true,
      });
      vectors.push(...tensor.tolist());
      tensor.dispose?.();
      self.postMessage({
        progress: Math.round((100 * vectors.length) / data.length),
      });
    }
    self.postMessage({ vectors });
  } catch (error) {
    console.error(error);
    self.postMessage({ error: true });
  }
};
