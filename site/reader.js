const button = document.querySelector("#read-aloud");
const panel = document.querySelector("#reader");
const voice = document.querySelector("#speech-voice");
const speed = document.querySelector("#speech-rate");
const message = document.querySelector("#speech-status");
const points = document.querySelector("#points");
let session;
let devices = [];
function refresh() {
  const previous = voice.value;
  devices =
    window.speechSynthesis?.getVoices().filter((v) => v.localService) ?? [];
  voice.querySelectorAll("[data-device]").forEach((o) => o.remove());
  for (const v of devices) {
    const option = new Option(v.name + " · Device", "device:" + v.voiceURI);
    option.dataset.device = "";
    voice.add(option);
  }
  if ([...voice.options].some((o) => o.value === previous))
    voice.value = previous;
}
refresh();
window.speechSynthesis?.addEventListener("voiceschanged", refresh);

export function stopReading() {
  const active = session;
  session = null;
  if (active) {
    clearTimeout(active.timer);
    active.worker?.terminate();
    active.context?.close();
    if (active.device) window.speechSynthesis.cancel();
  }
  points.querySelector(".reading")?.classList.remove("reading");
  button.textContent = "Read aloud";
  button.setAttribute("aria-pressed", "false");
  message.textContent = "";
  panel.hidden = true;
}
function start(index = 0) {
  const items = [...points.children];
  if (!items.length) return;
  const device = devices.find((v) => "device:" + v.voiceURI === voice.value);
  const current = { index, device };
  session = current;
  const rate = Number(speed.value);
  button.textContent = "Stop reading";
  button.setAttribute("aria-pressed", "true");
  panel.hidden = false;
  const text = (i) => items[i].firstChild.textContent.trim();
  function highlight(i) {
    current.index = i;
    points.querySelector(".reading")?.classList.remove("reading");
    items[i].classList.add("reading");
    message.textContent = i + 1 + " of " + items.length;
  }
  function fail() {
    if (session !== current) return;
    stopReading();
    panel.hidden = false;
    message.textContent = devices.length
      ? "Try another voice."
      : "Voice unavailable. Check your connection.";
  }
  function readDevice(i) {
    if (session !== current) return;
    if (i === items.length) return stopReading();
    const speech = new SpeechSynthesisUtterance(text(i));
    speech.rate = rate;
    speech.voice = device;
    speech.onend = () => readDevice(i + 1);
    speech.onerror = fail;
    highlight(i);
    window.speechSynthesis.speak(speech);
  }
  try {
    if (device) return readDevice(index);
    message.textContent = "Loading voice…";
    const context = (current.context = new AudioContext());
    context.resume().catch(fail);
    const worker = (current.worker = new Worker("./speech-worker.js", {
      type: "module",
    }));
    worker.onerror = fail;
    // Generate one sentence ahead so playback can start before the full summary is ready.
    let playing = false,
      ready;
    function request(i) {
      if (i >= items.length) return;
      current.timer = setTimeout(fail, 120000);
      worker.postMessage({
        index: i,
        text: text(i),
        voice: voice.value,
        speed: rate,
      });
    }
    function play() {
      if (session !== current || playing || !ready) return;
      const { audio, sampling_rate, index: i } = ready;
      ready = null;
      playing = true;
      const buffer = context.createBuffer(1, audio.length, sampling_rate);
      buffer.copyToChannel(audio, 0);
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);
      source.onended = () => {
        if (session !== current) return;
        if (i + 1 === items.length) return stopReading();
        playing = false;
        if (!ready) message.textContent = "Preparing next sentence…";
        play();
      };
      highlight(i);
      source.start();
      request(i + 1);
    }
    worker.onmessage = ({ data }) => {
      if (session !== current) return;
      clearTimeout(current.timer);
      if (data.percent !== undefined) {
        current.timer = setTimeout(fail, 120000);
        message.textContent =
          data.percent < 100
            ? "Loading voice · " + data.percent + "%"
            : "Preparing audio…";
        return;
      }
      if (!data.audio?.length) return fail();
      ready = data;
      play();
    };
    request(index);
  } catch {
    fail();
  }
}
button.onclick = () => (session ? stopReading() : start());
voice.onchange = speed.onchange = () => {
  if (!session) return;
  const index = session.index;
  stopReading();
  start(index);
};
window.addEventListener("pagehide", stopReading);
