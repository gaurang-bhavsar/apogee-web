import { prepareSource, pick, summarySize } from "./rank.js";
import { excerpts, highlights } from "./paper.js";
const $ = (id) => document.getElementById(id);
const paperLines = excerpts.map(([, text]) => text);
let analyzed = false,
  paperVectors,
  previous = [];
let edition = Math.floor(Math.random() * 12);
try {
  const saved = Number(sessionStorage.getItem("apogee.paperEdition"));
  if (Number.isSafeInteger(saved) && saved > 0) edition = saved;
} catch {
  /* Storage is optional in private browsing. */
}
let tab = "paper",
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
    .querySelector("main")
    .querySelectorAll("button,textarea,input,select")
    .forEach((el) => (el.disabled = value));
}
function reset() {
  $("explanation").hidden = true;
  lines = vectors = summary = passages = retained = null;
  $("points").replaceChildren();
  $("source").replaceChildren();
  $("map").replaceChildren();
  $("words").textContent =
    ($("paste").value.trim().match(/\S+/g)?.length || 0) + " words";
  $("comparison").hidden = $("output").hidden = $("tools").hidden = true;
  $("changes").replaceChildren();
  $("source").closest("details").open = false;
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
  $("original").hidden = tab !== "paper";
  $("go").firstChild.textContent =
    tab === "paper" ? "Another summary " : "Summarize ";
  reset();
  if (tab === "paper") showPaper();
}
for (const btn of $("tabs").children)
  btn.onclick = () => {
    if (btn.dataset.tab !== tab) switchTab(btn.dataset.tab);
  };
for (const id of ["paste", "address", "file"]) $(id).oninput = reset;
$("length").onchange = () => {
  if (tab === "paper" && !analyzed) showPaper();
  else if (passages) summarize(passages);
};
$("clear").onclick = () => {
  $("paste").value = "";
  reset();
  $("paste").focus();
};
async function read() {
  if (tab === "text") return $("paste").value;
  if (tab === "url") {
    const url = $("address").value.trim();
    if (!/^https:\/\//i.test(url))
      throw Error("Enter a public article URL starting with https://");
    status("Reading the article…");
    try {
      const response = await fetch("/api/article", {
        signal: AbortSignal.timeout(16000),
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });
      if (!response.ok) throw Error();
      const { text } = await response.json();
      if (typeof text !== "string") throw Error();
      return text;
    } catch {
      throw Error(
        "Unable to read this page. Try another public article or paste the text.",
      );
    }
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
  try {
    const doc = await task.promise.catch((error) => {
      throw Error(
        error.name === "PasswordException"
          ? "This PDF needs a password. Choose an unlocked copy."
          : "Unable to open this PDF. Choose a valid PDF file.",
      );
    });
    if (doc.numPages > 100)
      throw Error("Choose a PDF with 100 pages or fewer.");
    let text = "";
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      text +=
        " " + (await page.getTextContent()).items.map((t) => t.str).join(" ");
      page.cleanup();
      if (text.trim().length > 120000)
        throw Error("Choose a PDF with at most 120,000 characters.");
    }
    if (!text.trim())
      throw Error("No selectable text found. Scanned PDFs require OCR.");
    return text.trim().replace(/(\d) +\. +(?=\d)/g, "$1.");
  } finally {
    await task.destroy();
  }
}
async function encode(data, button = $("keywords")) {
  // Only one operation runs at a time. The user can finish without waiting
  // for a slow model download; the next source can try the model again.
  let timer;
  try {
    worker ??= new Worker("./model.js", { type: "module" });
    return await new Promise((resolve, reject) => {
      const fallback = () => reject(Error("Use keyword ranking"));
      button.disabled = false;
      button.hidden = false;
      button.onclick = fallback;
      timer = setTimeout(fallback, 90000);
      worker.onerror = fallback;
      worker.onmessage = ({ data }) => {
        if (data.error) return fallback();
        if (data.progress !== undefined) {
          clearTimeout(timer);
          timer = setTimeout(fallback, 90000);
          status("Analyzing source · " + data.progress + "%");
        } else resolve(data.vectors);
      };
      worker.postMessage(data);
    });
  } catch {
    worker?.terminate();
    worker = null;
    return null;
  } finally {
    clearTimeout(timer);
    button.onclick = null;
    button.hidden = true;
    if (worker) worker.onmessage = worker.onerror = null;
  }
}
function quote(parent, tag, i) {
  const node = add(parent, tag, lines[i] + " ");
  const cite = add(node, "button", "[" + (i + 1) + "]");
  cite.className = "citation";
  cite.setAttribute("aria-label", "View source sentence " + (i + 1));
  cite.onclick = () => {
    if (tab === "paper") return compare(i);
    $("source").closest("details").open = true;
    const sentence = $("source").children[i];
    sentence.tabIndex = -1;
    sentence.focus();
  };
}
function add(parent, tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  parent.append(node);
  return node;
}
function render(selected, label, original) {
  summary = selected.map((i) => "• " + lines[i]).join("\n\n");
  $("points").replaceChildren();
  $("source").replaceChildren();
  for (const i of selected) quote($("points"), "li", i);
  for (const line of lines) add($("source"), "li", line);
  $("meta").textContent =
    label + " · " + selected.length + " of " + original.length + " sentences";
  $("empty").hidden = true;
  $("output").hidden = $("tools").hidden = false;
  updateComparison(original, selected);
  if (tab === "paper")
    summary +=
      "\n\nExcerpts from “Observation of Gravitational Waves from a Binary Black Hole Merger”, B. P. Abbott et al. (LIGO Scientific Collaboration and Virgo Collaboration), Phys. Rev. Lett. 116, 061102 (2016). https://doi.org/10.1103/PhysRevLett.116.061102 · CC BY 3.0 https://creativecommons.org/licenses/by/3.0/ · Formatting normalized, reference markers omitted.";
}
function showPaper() {
  analyzed = false;
  lines = paperLines;
  vectors = paperVectors;
  const selected = highlights(Number($("length").value), edition++);
  try {
    sessionStorage.setItem("apogee.paperEdition", String(edition));
  } catch {
    /* Keep rotating in memory if storage is disabled. */
  }
  render(selected, "Paper highlights", paperLines);
  for (const [j, item] of [...$("points").children].entries()) {
    if (!previous.includes(selected[j])) {
      item.classList.add("fresh");
      item.style.animationDelay = j * 45 + "ms";
    }
  }
  previous = selected;
}
// Keep the original order. When a passage repeats, the summary quotes
// its first occurrence and subsequent copies count as cuts.
let passages, retained;
function updateComparison(original, selected) {
  passages = original;
  retained = new Set(selected.map((i) => original.indexOf(lines[i])));
  const words = (list) => list.join(" ").trim().split(/\s+/).length;
  const before = words(original),
    after = words(selected.map((i) => lines[i]));
  const reduction = Math.round(100 * (1 - after / before));
  const shorter =
    before === after
      ? "Same length"
      : (reduction === 100 ? ">99" : reduction || "<1") + "% shorter";
  $("comparison").hidden = false;
  const totals =
    before.toLocaleString("en-US") +
    " → " +
    after.toLocaleString("en-US") +
    " words";
  $("diff-stats").textContent = totals + " · " + shorter;
  if (tab === "paper") status(totals);
  $("kept").textContent = retained.size + " kept";
  $("cut").textContent = original.length - retained.size + " cut";
  $("savings").textContent = shorter;
  $("changes").replaceChildren();
  $("map").replaceChildren();
  // Bound the number of bars so long documents still fit small screens.
  const size = Math.ceil(original.length / 72);
  const bars = [];
  for (let start = 0; start < original.length; start += size) {
    const group = original.slice(start, start + size);
    bars.push({
      height: group.reduce((sum, t) => sum + t.length, 0),
      kept: group.some((_, i) => retained.has(start + i)),
    });
  }
  const peak = Math.max(...bars.map((b) => b.height));
  bars.forEach(({ height, kept }, i) => {
    const bar = add($("map"), "span", "");
    bar.style.height = Math.round(10 + (90 * height) / peak) + "%";
    bar.style.animationDelay = i * 6 + "ms";
    bar.classList.toggle("kept", kept);
  });
}
function compare(i) {
  const container = $("changes");
  $("hide-cuts").checked = false;
  $("diff").querySelector(".credit").hidden = tab !== "paper";
  if (!container.children.length) {
    const rows = document.createDocumentFragment();
    passages.forEach((text, index) => {
      const kept = retained.has(index);
      const row = add(rows, "div", "");
      row.className = kept ? "kept" : "omitted";
      row.tabIndex = -1;
      if (tab === "paper") {
        const page = excerpts[index][0];
        const link = add(row, "a", "p. " + page);
        link.href = $("original").href + "#page=" + page;
        link.target = "_blank";
        link.rel = "noopener";
      } else add(row, "span", String(index + 1));
      add(row, kept ? "mark" : "del", text);
    });
    container.append(rows);
  }
  $("diff").showModal();
  if (i === undefined) container.scrollTop = 0;
  else container.children[i].focus();
}
$("hide-cuts").onchange = () => {
  $("changes").scrollTop = 0;
};
$("map").onclick = $("compare").onclick = () => compare();
$("close").onclick = () => $("diff").close();
switchTab("paper");

function revealResult() {
  if (innerWidth <= 800)
    $("result").scrollIntoView({
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
}
function summarize(original) {
  const selected = pick(
    lines,
    vectors,
    summarySize(lines.length, Number($("length").value)),
  );
  render(selected, vectors ? "Local AI" : "Keyword fallback", original);
  status(
    vectors
      ? "Done · AI ran in this browser."
      : "Done · Used keyword ranking in this browser.",
  );
}

fetch("/api/explain")
  .then((r) => (r.ok ? r.json() : null))
  .then((data) => {
    $("explain").hidden = data?.enabled !== true;
  })
  .catch(() => {}); // Optional on static hosts.

async function paperAction(button, loading, action) {
  if (busy) return;
  const label = button.textContent;
  lock(true);
  button.textContent = loading;
  button.setAttribute("aria-busy", "true");
  status(loading);
  try {
    await action();
    revealResult();
  } catch {
    status("Couldn’t finish. Try again or use another summary.", true);
  } finally {
    button.textContent = label;
    button.removeAttribute("aria-busy");
    lock(false);
  }
}
$("analyze").onclick = () =>
  paperAction($("analyze"), "Analyzing…", async () => {
    paperVectors ??= await encode(paperLines);
    vectors = paperVectors;
    analyzed = true;
    summarize(paperLines);
  });
$("explain").onclick = () =>
  paperAction($("explain"), "Explaining…", async () => {
    const response = await fetch("/api/explain", {
      method: "POST",
      headers: { "X-Apogee-Paper": "GW150914" },
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) throw Error();
    const { discovery, evidence, impact } = await response.json();
    if (
      ![discovery, evidence, impact].every(
        (v) => typeof v === "string" && v.trim(),
      )
    )
      throw Error();
    const box = $("explanation");
    box.replaceChildren();
    add(box, "strong", "In plain English · Groq");
    for (const [label, text] of [
      ["Discovery", discovery],
      ["Evidence", evidence],
      ["Why it matters", impact],
    ]) {
      const row = add(box, "p", "");
      add(row, "b", label + " · ");
      row.append(text);
    }
    box.hidden = false;
    status("Explanation ready. Compare the quotes below.");
  });
$("go").onclick = async () => {
  if (tab === "paper") {
    showPaper();
    revealResult();
    return;
  }
  if (busy) return;
  lock(true);
  reset();
  try {
    const { original, lines: unique } = prepareSource(await read());
    lines = unique;
    status("Loading local AI… The first download may take a minute.");
    vectors = await encode(lines);
    summarize(original);
    revealResult();
  } catch (e) {
    status(e.message, true);
  } finally {
    lock(false);
  }
};
document.querySelector("form").onsubmit = async (e) => {
  e.preventDefault();
  const q = $("question").value.trim();
  if (busy || $("output").hidden) return;
  if (!q) {
    $("question").focus();
    return;
  }
  lock(true);
  try {
    const quick = $("quick-answer");
    if (tab === "paper" && paperVectors === undefined) {
      status("Loading local AI…");
      paperVectors = await encode(paperLines, quick);
      vectors = paperVectors;
    }
    const query = vectors ? (await encode([q], quick))?.[0] : null;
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
    for (const i of matches) quote(box, "p", i);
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
