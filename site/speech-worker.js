import { KokoroTTS } from "./vendor/kokoro.js";
let model;
self.onmessage = async ({ data: { text, voice, speed, index } }) => {
  try {
    let last = -1;
    model ??= await KokoroTTS.from_pretrained(
      "onnx-community/Kokoro-82M-v1.0-ONNX",
      {
        dtype: "q8",
        device: "wasm",
        progress_callback: ({ file, progress }) => {
          if (!file?.endsWith(".onnx") || !Number.isFinite(progress)) return;
          const percent = Math.floor(progress);
          if (percent > last) {
            last = percent;
            self.postMessage({ percent });
          }
        },
      },
    );
    const { audio, sampling_rate } = await model.generate(text, {
      voice,
      speed,
    });
    self.postMessage({ audio, sampling_rate, index }, [audio.buffer]);
  } catch (error) {
    console.warn("Narration unavailable", error.name);
    self.postMessage({ error: true });
  }
};
