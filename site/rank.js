export function split(text) {
  return [...new Set(segments(text))];
}
// Preserve repeated passages for the diff while ranking unique sentences.
export function segments(text, limit = Infinity) {
  const segmenter = new Intl.Segmenter("en", { granularity: "sentence" });
  const result = [];
  for (const paragraph of text.trim().split(/\r?\n+/)) {
    // Keep author initials with the name. Use offsets from a same-length
    // mask so the actual quoted text still contains the original dots.
    const source = paragraph.replace(/\s+/g, " ").trim();
    const masked = source.replace(
      /\b([A-Z])\.(?= (?:[A-Z]\.|[A-Z][a-z]))/g,
      "$1·",
    );
    for (const { segment, index } of segmenter.segment(masked)) {
      const pieces =
        source
          .slice(index, index + segment.length)
          .match(/.{1,480}(?:\s|$)|.{1,480}/gu) || [];
      for (const piece of pieces) {
        if (piece.trim()) result.push(piece.trim());
        if (result.length > limit)
          throw Error(
            "Choose a shorter section of up to " +
              limit.toLocaleString("en-US") +
              " sentences.",
          );
      }
    }
  }
  return result;
}

export function prepareSource(text) {
  const value = text.trim();
  if (value.length < 40 || text.length > 120000 || !/[\p{L}\p{N}]/u.test(value))
    throw Error("Use between 40 and 120,000 characters of readable text.");
  const original = segments(value, 1000);
  return { original, lines: [...new Set(original)] };
}
const stop = new Set(
  "an as at be by do he if in is it me my no of on or so to up we the for and that with this when where what why how who are was were has had can from into does did have about would could they their there which its but his she some will than them you our".split(
    " ",
  ),
);
function tokens(s) {
  return [
    ...new Set(
      (s.toLowerCase().match(/[\p{L}\d]+/gu) || []).filter(
        (w) => !stop.has(w) && (w.length > 1 || /\d/.test(w)),
      ),
    ),
  ];
}
const dot = (a, b) => a.reduce((v, n, i) => v + n * b[i], 0);
export function pick(lines, vectors, count, question = "", query) {
  if (!lines.length || count <= 0) return [];
  // A bibliography, page number, or author roster shouldn't define the
  // topic of the summary. Leave it available for comparison and questions.
  const prose = lines.map(
    (line) =>
      (line.match(/\p{L}{3,}/gu)?.length ?? 0) >= 4 &&
      (line.match(/\b[A-Z]\./g)?.length ?? 0) < 4 &&
      !/^\[\d+\]/.test(line) &&
      !/\bet al\.$|(?:\b[A-Z] ){5}/.test(line),
  );
  const candidates = lines.map((_, i) => i).filter((i) => prose[i]);
  const focus =
    !question && candidates.length >= count
      ? candidates
      : lines.map((_, i) => i);
  const words = lines.map(tokens),
    freq = new Map();
  for (const i of focus)
    for (const w of words[i]) freq.set(w, (freq.get(w) || 0) + 1);
  const terms = tokens(question);
  const center =
    !question &&
    vectors &&
    vectors[0].map(
      (_, j) => focus.reduce((a, i) => a + vectors[i][j], 0) / focus.length,
    );
  const eligible = new Set(focus);
  const scores = words.map((list, i) => {
    if (!eligible.has(i)) return -Infinity;
    const overlap =
      terms.filter((t) => list.includes(t)).length / Math.max(1, terms.length);
    if (question)
      return overlap * 0.45 + (query ? dot(vectors[i], query) * 0.55 : 0);
    const common =
      list.reduce((n, w) => n + Math.log(freq.get(w)), 0) /
      Math.max(1, list.length);
    return (
      common * 0.22 +
      (vectors ? dot(vectors[i], center) : 0) +
      0.12 / (i + 1) +
      Math.min(0.14, list.length * 0.012) +
      (list.length >= 5 ? 0.08 : 0)
    );
  });
  const chosen = [];
  while (chosen.length < Math.min(count, lines.length)) {
    let best = -Infinity,
      index = -1;
    scores.forEach((score, i) => {
      if (chosen.includes(i)) return;
      const redundancy = chosen.reduce(
        (m, j) =>
          Math.max(
            m,
            vectors
              ? dot(vectors[i], vectors[j])
              : words[i].filter((w) => words[j].includes(w)).length /
                  Math.max(1, words[i].length),
          ),
        0,
      );
      const value = score - 0.25 * redundancy;
      if (value > best) {
        best = value;
        index = i;
      }
    });
    if (question && scores[index] < (query ? 0.19 : 0.06)) break;
    chosen.push(index);
  }
  return question ? chosen : chosen.sort((a, b) => a - b);
}

// For short sources keep the three length settings meaningful and avoid
// returning the entire document when it has more than one sentence.
export function summarySize(total, limit) {
  if (total < 2) return total;
  const fraction = limit === 3 ? 0.35 : limit === 5 ? 0.55 : 0.75;
  return Math.min(total - 1, limit, Math.ceil(total * fraction));
}
