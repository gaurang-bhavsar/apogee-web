import { split, pick } from "./rank.js";
const $ = (id) => document.getElementById(id);
const sample =
  "In 2024, a neighborhood library launched a lending program for household tools. Residents could borrow drills, sewing machines and garden equipment for a week with a library card. The program started with 80 tools donated by local businesses. Within six months, more than 400 families borrowed equipment. The library estimated that sharing tools saved residents $28,000 in purchases. A lack of repair staff became the biggest challenge as demand grew. Volunteers began running repair workshops every Saturday to keep the tools available. The library plans to expand the program to two more branches next year.";
let tab = "text",
  worker,
  lines,
  vectors,
  summary,
  busy = false;
function status(message, error = false) {
  $("state").textContent = message;
  $("state").classList.toggle("error", error);
}
function lock(value) {
  busy = value;
  document
    .querySelectorAll("button,textarea,input,select")
    .forEach((el) => (el.disabled = value));
}
function reset() {
  $("words").textContent =
    ($("paste").value.trim().match(/\S+/g)?.length || 0) + " words";
  $("output").hidden = $("tools").hidden = true;
  $("empty").hidden = false;
  $("answers").replaceChildren();
  $("question").value = "";
  status("On-device AI · First use downloads a model from Hugging Face.");
}
function switchTab(name) {
  tab = name;
  for (const btn of $("tabs").children) {
    const active = btn.dataset.tab === name;
    btn.setAttribute("aria-pressed", String(active));
    $(btn.dataset.tab).hidden = !active;
  }
  reset();
}
for (const btn of $("tabs").children)
  btn.onclick = () => switchTab(btn.dataset.tab);
for (const id of ["paste", "address", "file", "length"]) $(id).oninput = reset;
$("sample").onclick = () => {
  $("paste").value = sample;
  switchTab("text");
};
$("clear").onclick = () => {
  $("paste").value = "";
  reset();
};
async function read() {
  if (tab === "text") return $("paste").value;
  if (tab === "url") {
    const url = $("address").value.trim();
    if (!/^https:\/\//i.test(url))
      throw Error("Enter a public article URL starting with https://");
    status("Reading the article…");
    const response = await fetch("/api/article", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
    if (!response.ok)
      throw Error(
        "Unable to read this page. Try another public article or paste the text.",
      );
    return (await response.json()).text;
  }
  const file = $("file").files[0];
  if (!file || file.size > 15 * 1024 * 1024)
    throw Error("Select a PDF up to 15 MB.");
  status("Reading PDF…");
  const pdf = await import("./vendor/pdf.min.mjs");
  pdf.GlobalWorkerOptions.workerSrc = "./vendor/pdf.worker.min.mjs";
  const task = pdf.getDocument({
    data: await file.arrayBuffer(),
    isEvalSupported: false,
    cMapUrl: "/vendor/cmaps/",
    standardFontDataUrl: "/vendor/standard_fonts/",
    wasmUrl: "/vendor/wasm/",
  });
  const doc = await task.promise;
  try {
    if (doc.numPages > 100)
      throw Error("Choose a PDF with 100 pages or fewer.");
    let text = "";
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      text +=
        " " + (await page.getTextContent()).items.map((t) => t.str).join(" ");
      page.cleanup();
      if (text.length > 120000) break;
    }
    if (!text.trim())
      throw Error("No selectable text found. Scanned PDFs require OCR.");
    return text;
  } finally {
    await task.destroy();
  }
}
function encode(data) {
  return new Promise((resolve, reject) => {
    worker ??= new Worker("./model.js", { type: "module" });
    const fail = () => {
      clearTimeout(timer);
      worker.terminate();
      worker = null;
      reject(Error("Model unavailable"));
    };
    const timer = setTimeout(fail, 90000);
    worker.onerror = fail;
    worker.onmessage = ({ data }) => {
      if (data.error) return fail();
      if (data.progress)
        return status("Analyzing source · " + data.progress + "%");
      clearTimeout(timer);
      resolve(data.vectors);
    };
    worker.postMessage(data);
  });
}
function add(parent, tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  parent.append(node);
  return node;
}
$("go").onclick = async () => {
  if (busy) return;
  lock(true);
  reset();
  try {
    const text = (await read()).trim();
    if (text.length < 40 || text.length > 120000)
      throw Error("Use between 40 and 120,000 characters of readable text.");
    lines = split(text);
    if (lines.length > 1000)
      throw Error("Choose a shorter section of up to 1,000 sentences.");
    status("Loading local AI… The first download may take a minute.");
    vectors = await encode(lines).catch(() => null);
    const selected = pick(
      lines,
      vectors,
      Math.min(
        Number($("length").value),
        Math.max(1, Math.ceil(lines.length * 0.6)),
      ),
    );
    summary = selected.map((i) => "• " + lines[i]).join("\n\n");
    $("points").replaceChildren();
    $("source").replaceChildren();
    for (const i of selected)
      add($("points"), "li", lines[i] + " [" + (i + 1) + "]");
    for (const line of lines) add($("source"), "li", line);
    $("meta").textContent =
      (vectors ? "Local AI" : "Keyword fallback") +
      " · " +
      selected.length +
      " of " +
      lines.length +
      " sentences";
    $("empty").hidden = true;
    $("output").hidden = $("tools").hidden = false;
    status(
      vectors
        ? "Done · AI ran in this browser."
        : "Model unavailable. Using keyword ranking instead.",
    );
    if (innerWidth <= 800) $("result").scrollIntoView({ behavior: "smooth" });
  } catch (e) {
    status(e.message, true);
  } finally {
    lock(false);
  }
};
document.querySelector("form").onsubmit = async (e) => {
  e.preventDefault();
  const q = $("question").value.trim();
  if (!q || busy) return;
  lock(true);
  try {
    const query = vectors ? (await encode([q]).catch(() => []))[0] : null;
    const matches = pick(lines, vectors, 2, q, query);
    const box = document.createElement("article");
    $("answers").prepend(box);
    add(box, "strong", q);
    add(
      box,
      "p",
      matches.length
        ? query
          ? "Closest AI matches"
          : "Keyword matches"
        : "No matching passage found. Try a more specific question.",
    );
    for (const i of matches) add(box, "p", lines[i] + " [" + (i + 1) + "]");
    $("question").value = "";
    status("Answers quote the numbered source sentences.");
  } finally {
    lock(false);
  }
};
$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(summary);
    status("Summary copied.");
  } catch {
    status(
      "Clipboard unavailable. Select and copy the summary manually.",
      true,
    );
  }
};
$("download").onclick = () => {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([summary], { type: "text/plain;charset=utf-8" }),
  );
  link.download = "apogee-summary.txt";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
};
