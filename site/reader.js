const $ = (id) => document.getElementById(id);
const synth = window.speechSynthesis;
const rates = [1, 1.25, 1.5, 2, 0.8];
let rate = 1,
  lines = [],
  words = [],
  position = 0,
  active,
  timer,
  waiting;
const bars = $("bars");
const button = $("read-aloud");
const seek = $("seek");

// A text-derived waveform. Each bar covers a portion of the summary.
function waveform() {
  const count = Math.max(16, Math.round(bars.clientWidth / 7));
  if (count === bars.childElementCount) return;
  bars.replaceChildren();
  for (let i = 0; i < count; i++) {
    const bar = document.createElement("i");
    const weight = words[Math.floor((i * words.length) / count)]?.length || 3;
    bar.style.height =
      Math.min(38, 10 + weight * 2 + 7 * Math.sin(i * 1.7) ** 2) + "px";
    bars.append(bar);
  }
  paint();
}
new ResizeObserver(waveform).observe(bars);

function paint() {
  const percent = position / Math.max(1, words.length);
  seek.value = position;
  seek.setAttribute("aria-valuetext", Math.round(percent * 100) + "% read");
  const current = Math.floor(percent * bars.childElementCount);
  for (const [i, bar] of Array.from(bars.children).entries()) {
    bar.classList.toggle("played", i < current);
    bar.classList.toggle(
      "current",
      i === current && (active != null || position > 0),
    );
  }
  const label = active
    ? "Pause"
    : position === words.length
      ? "Replay"
      : position
        ? "Resume"
        : "Read aloud";
  button.title = label;
  button.setAttribute("aria-label", label);
  $("reader").toggleAttribute("data-playing", !!active);
  const line = words[position]?.line;
  for (const [i, item] of Array.from($("points").children).entries())
    item.classList.toggle("reading", i === line && (!!active || position > 0));
}
function cancel() {
  clearTimeout(waiting);
  clearInterval(timer);
  const wasPlaying = active;
  active = null;
  if (wasPlaying) synth.cancel();
}
export function stopReading() {
  cancel();
  position = 0;
  resumeAfterSeek = false;
  $("speech-status").textContent = "";
  paint();
}
export function setSummary(text) {
  stopReading();
  lines = text;
  words = lines.flatMap((line, i) =>
    Array.from(line.matchAll(/\S+/gu), (m) => ({
      line: i,
      index: m.index,
      length: m[0].length,
    })),
  );
  seek.max = words.length;
  bars.replaceChildren();
  waveform();
}
function localVoice() {
  const voices = synth?.getVoices().filter((v) => v.localService) ?? [];
  const english = voices.filter((v) => /^en\b/i.test(v.lang));
  return (
    english.find((v) => /enhanced|premium|natural/i.test(v.name)) ??
    english.find((v) => v.default) ??
    english[0] ??
    voices.find((v) => v.default) ??
    voices[0]
  );
}
function play() {
  cancel();
  if (!words.length) return;
  if (position >= words.length) position = 0;
  const voice = localVoice();
  if (!voice || !window.SpeechSynthesisUtterance) {
    $("speech-status").textContent =
      "No local voice available. Enable a voice in your device’s speech settings.";
    paint();
    return;
  }
  $("speech-status").textContent = "";
  const start = position;
  const { line, index } = words[start];
  let next = start + 1;
  while (words[next]?.line === line) next++;
  const speech = new SpeechSynthesisUtterance(lines[line].slice(index));
  speech.voice = voice;
  speech.lang = voice.lang;
  speech.rate = rate;
  active = speech;
  paint();
  const fail = () => {
    if (active !== speech) return;
    cancel();
    paint();
    $("speech-status").textContent =
      "Couldn’t start the device voice. Try again.";
  };
  waiting = setTimeout(fail, 8000);
  speech.onstart = () => {
    if (active !== speech) return;
    clearTimeout(waiting);
    // Some local engines only report sentence boundaries.
    timer = setInterval(
      () => {
        if (position + 1 < next) {
          position++;
          paint();
        }
      },
      60000 / (155 * rate),
    );
  };
  speech.onboundary = (e) => {
    if (active !== speech || e.name !== "word") return;
    clearInterval(timer);
    position = start;
    while (
      position + 1 < next &&
      words[position + 1].index <= index + e.charIndex
    )
      position++;
    paint();
  };
  speech.onend = () => {
    if (active !== speech) return;
    active = null;
    clearInterval(timer);
    clearTimeout(waiting);
    position = next;
    if (next < words.length) play();
    else paint();
  };
  speech.onerror = fail;
  try {
    synth.speak(speech);
  } catch {
    fail();
  }
}
// Resume at the current word even on mobile engines that cancel on pause.
button.onclick = () => {
  if (active) {
    cancel();
    paint();
    button.title = "Resume";
    button.setAttribute("aria-label", "Resume");
  } else play();
};
$("restart").onclick = () => {
  position = 0;
  play();
};
$("speech-rate").onclick = () => {
  rate = rates[(rates.indexOf(rate) + 1) % rates.length];
  $("speech-rate").textContent = rate + "×";
  $("speech-rate").setAttribute(
    "aria-label",
    "Reading speed, " + rate + " times",
  );
  if (active) play();
};
let resumeAfterSeek = false;
synth?.addEventListener?.("voiceschanged", () => {
  if (localVoice() && $("speech-status").textContent.startsWith("No local"))
    $("speech-status").textContent = "";
});
seek.oninput = () => {
  if (active) {
    resumeAfterSeek = true;
    cancel();
  }
  position = Number(seek.value);
  paint();
};
seek.onchange = () => {
  if (resumeAfterSeek && position < words.length) play();
  resumeAfterSeek = false;
};
window.addEventListener("pagehide", stopReading);
