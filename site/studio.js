import { wikipediaText } from "./wikipedia.js";
import { stopReading, setSummary } from "./reader.js";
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
    .forEach((el) => {
      if (!el.closest("#reader")) el.disabled = value;
    });
}
function reset() {
  stopReading();
  $("explanation").hidden = true;
  lines = vectors = summary = passages = retained = null;
  $("points").replaceChildren();
  $("source").replaceChildren();
  $("map").replaceChildren();
  $("words").textContent =
    ($("paste").value.trim().match(/\S+/g)?.length || 0) + " words";
  $("comparison").hidden = $("output").hidden = $("tools").hidden = true;
  $("changes").replaceChildren();
  $("matches").replaceChildren();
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
$("address").onkeydown = (event) => {
  if (event.key === "Enter" && !event.isComposing) {
    event.preventDefault();
    $("go").click();
  }
};
async function read() {
  if (tab === "text") return $("paste").value;
  if (tab === "url") {
    const url = $("address").value.trim();
    if (!/^https:\/\//i.test(url))
      throw Error("Enter a public article URL starting with https://");
    let link;
    try {
      link = new URL(url);
      if (link.username || link.password || link.port || url.length > 2048)
        throw Error();
    } catch {
      throw Error("Enter a valid public HTTPS article URL.");
    }
    $("go").firstChild.textContent = "Reading article… ";
    status("Reading the article…");
    const wiki = await wikipediaText(link).catch(() => null);
    if (wiki) return wiki;
    let response;
    try {
      response = await fetch("/api/article", {
        signal: AbortSignal.timeout(16000),
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: link.href }),
      });
    } catch (error) {
      throw Error(
        error.name === "TimeoutError"
          ? "Article timed out. Retry or paste the text."
          : "Couldn’t connect to the article reader. Check your connection.",
      );
    }
    if (response.status === 413)
      throw Error("Article too large. Paste a shorter section.");
    if (response.status === 504)
      throw Error("Article timed out. Retry or paste the text.");
    if (response.status >= 500 || response.status === 404)
      throw Error(
        "Article reader unavailable. Paste the article text to continue.",
      );
    if (!response.ok)
      throw Error(
        "Unable to read this page. Try another public article or paste the text.",
      );
    const data = await response.json().catch(() => null);
    if (typeof data?.text !== "string")
      throw Error("Invalid article response. Retry or paste the text.");
    return data.text;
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
    cMapUrl: "./vendor/cmaps/",
    standardFontDataUrl: "./vendor/standard_fonts/",
    wasmUrl: "./vendor/wasm/",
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
          const label =
            (data.stage || "Analyzing") +
            (data.progress === null ? "…" : " · " + data.progress + "%");
          if ($("analyze").hasAttribute("aria-busy"))
            $("analyze").textContent = label;
          status(label);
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
    populateSource();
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
function populateSource() {
  if (!lines || $("source").childElementCount) return;
  const rows = document.createDocumentFragment();
  for (const line of lines) add(rows, "li", line);
  $("source").append(rows);
}
const sourceDetails = $("source").closest("details");
sourceDetails.ontoggle = () => {
  if (sourceDetails.open) populateSource();
};
function render(selected, label, original) {
  $("points").classList.remove("analyzed");
  setSummary(selected.map((i) => lines[i]));
  summary = selected.map((i) => "• " + lines[i]).join("\n\n");
  $("points").replaceChildren();
  for (const i of selected) quote($("points"), "li", i);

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
  $("diff-stats").textContent = shorter;
  $("before-count").textContent = before.toLocaleString("en-US") + " words";
  $("after-count").textContent = after.toLocaleString("en-US") + " words";
  $("relative-size").style.width = (100 * after) / before + "%";
  if (tab === "paper") status(totals);
  $("kept").textContent = retained.size + " kept";
  $("cut").textContent = original.length - retained.size + " cut";
  $("diff-kept").textContent = "✓ " + $("kept").textContent;
  $("diff-cut").textContent = "− " + $("cut").textContent;
  $("savings").textContent = shorter;
  $("changes").replaceChildren();
  $("matches").replaceChildren();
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
const sourcePane = $("changes"),
  summaryPane = $("matches"),
  bridge = $("bridge");
let activeMatch = 0,
  matchIndices = [],
  frame;
function drawLink() {
  frame = 0;
  if (!$("diff").open || activeMatch < 0) return;
  const source = sourcePane.children[matchIndices[activeMatch]];
  const target = summaryPane.children[activeMatch];
  const box = bridge.getBoundingClientRect();
  if (!box.width) return;
  const middle = (el) => {
    const rect = el.getBoundingClientRect();
    return rect.top + rect.height / 2 - box.top;
  };
  const y1 = middle(source),
    y2 = middle(target),
    w = box.width;
  bridge.style.visibility =
    Math.min(y1, y2) < 0 || Math.max(y1, y2) > box.height
      ? "hidden"
      : "visible";
  bridge.firstElementChild.setAttribute(
    "d",
    `M0 ${y1} C${w * 0.55} ${y1},${w * 0.45} ${y2},${w} ${y2}`,
  );
  bridge.children[1].setAttribute("cy", y1);
  bridge.children[2].setAttribute("cy", y2);
  bridge.children[2].setAttribute("cx", w);
}
function requestLink() {
  frame ||= requestAnimationFrame(drawLink);
}
for (const pane of [sourcePane, summaryPane])
  pane.addEventListener("scroll", requestLink);
new ResizeObserver(requestLink).observe(sourcePane);
function jumpTo(pane, item, smooth) {
  const area = pane.getBoundingClientRect(),
    rect = item.getBoundingClientRect();
  const margin = Math.max(0, (area.height - rect.height) * 0.32);
  pane.scrollTo({
    top: pane.scrollTop + rect.top - area.top - margin,
    behavior:
      smooth && !matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "smooth"
        : "instant",
  });
}
function selectMatch(n, smooth = true, origin = null) {
  activeMatch = (n + matchIndices.length) % matchIndices.length;
  const source = sourcePane.children[matchIndices[activeMatch]];
  const target = summaryPane.children[activeMatch];
  sourcePane.querySelector(".active")?.classList.remove("active");
  source.classList.add("active");
  for (const item of summaryPane.children)
    item.setAttribute("aria-pressed", String(item === target));
  $("match-position").textContent =
    activeMatch + 1 + " / " + matchIndices.length;
  if (origin !== sourcePane) jumpTo(sourcePane, source, smooth);
  if (origin !== summaryPane) jumpTo(summaryPane, target, smooth);
  requestLink();
}
function compare(i) {
  $("hide-cuts").checked = false;
  $("diff").querySelector(".credit").hidden = tab !== "paper";
  matchIndices = [...retained];
  if (!sourcePane.children.length) {
    const rows = document.createDocumentFragment();
    passages.forEach((text, index) => {
      const n = matchIndices.indexOf(index);
      const row = add(rows, "div", "");
      row.className = n < 0 ? "omitted" : "kept";
      row.tabIndex = -1;
      if (tab === "paper") {
        const page = excerpts[index][0];
        const link = add(row, "a", "p. " + page);
        link.href = $("original").href + "#page=" + page;
        link.target = "_blank";
        link.rel = "noopener";
      } else add(row, "span", String(index + 1));
      if (n < 0) {
        add(row, "del", text);
        return;
      }
      const quote = add(row, "button", "");
      quote.title = "Show summary point " + (n + 1);
      add(quote, "mark", text);
      quote.onclick = () => selectMatch(n, true, sourcePane);
      const point = add(summaryPane, "button", "");
      add(point, "b", String(n + 1).padStart(2, "0"));
      add(point, "span", text);
      point.onclick = () => selectMatch(n, true, summaryPane);
    });
    sourcePane.append(rows);
  }
  $("diff").showModal();
  const cited = i === undefined ? null : passages.indexOf(lines[i]);
  const n = matchIndices.indexOf(cited);
  $("prev-match").disabled = $("next-match").disabled =
    matchIndices.length === 1;
  if (cited !== null && n < 0) {
    // A question can cite a passage that was left out of the summary.
    activeMatch = -1;
    sourcePane.querySelector(".active")?.classList.remove("active");
    for (const item of summaryPane.children)
      item.setAttribute("aria-pressed", "false");
    bridge.style.visibility = "hidden";
    $("match-position").textContent = "Omitted";
    summaryPane.scrollTop = 0;
  } else selectMatch(n < 0 ? 0 : n, false);
  if (cited !== null) {
    const row = sourcePane.children[cited];
    row.focus({ preventScroll: true });
    jumpTo(sourcePane, row, false);
  }
}
$("prev-match").onclick = () =>
  selectMatch(activeMatch < 0 ? -1 : activeMatch - 1);
$("next-match").onclick = () => selectMatch(activeMatch + 1);
$("hide-cuts").onchange = () => selectMatch(Math.max(0, activeMatch), false);
$("diff").onkeydown = (event) => {
  if (event.altKey || event.metaKey || event.ctrlKey) return;
  if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
    event.preventDefault();
    $(event.key === "ArrowRight" ? "next-match" : "prev-match").click();
  }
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
  paperAction($("analyze"), "Loading AI…", async () => {
    paperVectors ??= await encode(paperLines);
    vectors = paperVectors;
    analyzed = true;
    summarize(paperLines);
    $("points").classList.remove("analyzed");
    requestAnimationFrame(() => {
      if (analyzed && tab === "paper") $("points").classList.add("analyzed");
    });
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
    $("go").firstChild.textContent = "Analyzing… ";
    status("Loading local AI… The first download may take a minute.");
    vectors = await encode(lines);
    summarize(original);
    revealResult();
  } catch (e) {
    status(e.message, true);
  } finally {
    $("go").firstChild.textContent = "Summarize ";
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

// Cropped figures from GW150914.pdf. Captions are editorial, independent of the rotating quotes.
const figures = [
  {
    number: 1,
    page: 2,
    alt: "Hanford and Livingston strain measurements and frequency plots",
    caption:
      "Two detectors 3,000 km apart caught the same ripple in space-time.",
  },
  {
    number: 2,
    page: 3,
    alt: "Black hole separation, speed and wave amplitude during the merger",
    caption: "The waves grew stronger as two black holes spiraled into one.",
  },
  {
    number: 4,
    page: 6,
    alt: "Two searches comparing the detected event with background noise",
    caption: "Two searches found the same signal well above the noise.",
  },
];
let figureIndex = 0;
function showFigure(index) {
  figureIndex = (index + figures.length) % figures.length;
  const { number, alt, caption } = figures[figureIndex];
  $("figure-image").src = "assets/ligo-" + number + ".webp";
  $("figure-image").alt = alt;
  $("figure-label").textContent = "Fig. " + number + " · In plain English";
  $("takeaway").textContent = caption;
  $("figure-count").textContent = figureIndex + 1 + " / " + figures.length;
}
showFigure(0);
$("next-figure").onclick = () => showFigure(figureIndex + 1);
$("prev-figure").onclick = () => showFigure(figureIndex - 1);
$("expand-figure").onclick = () => {
  const { number, page, alt, caption } = figures[figureIndex];
  $("figure-title").textContent = "Figure " + number;
  $("large-figure").src = $("figure-image").src;
  $("large-figure").alt = alt;
  $("figure-summary").textContent = caption;
  $("figure-page").href = $("original").href + "#page=" + page;
  $("figure-page").textContent = "PDF · Page " + page + " ↗";
  $("figure-detail").showModal();
};
$("close-figure").onclick = () => $("figure-detail").close();
