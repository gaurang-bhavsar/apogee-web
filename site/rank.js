export function split(text) {
  const segmenter = new Intl.Segmenter("en", { granularity: "sentence" });
  return [
    ...new Set(
      Array.from(segmenter.segment(text.replace(/\s+/g, " ").trim()), (s) =>
        s.segment.trim(),
      )
        .flatMap((s) => s.match(/.{1,480}(?:\s|$)|.{1,480}/gu) || [])
        .filter(Boolean),
    ),
  ];
}
const stop = new Set(
  "the for and that with this when where what why how who are was were has had can from into does did have about would could they their there which its but his she some will than them you our".split(
    " ",
  ),
);
function tokens(s) {
  return [
    ...new Set(
      (s.toLowerCase().match(/[\p{L}\d]+/gu) || []).filter(
        (w) => !stop.has(w) && (w.length > 2 || /\d/.test(w)),
      ),
    ),
  ];
}
const dot = (a, b) => a.reduce((v, n, i) => v + n * b[i], 0);
export function pick(lines, vectors, count, question = "", query) {
  const words = lines.map(tokens),
    freq = new Map();
  for (const list of words)
    for (const w of list) freq.set(w, (freq.get(w) || 0) + 1);
  const terms = tokens(question);
  const center =
    vectors &&
    vectors[0].map(
      (_, j) => vectors.reduce((a, v) => a + v[j], 0) / lines.length,
    );
  const scores = words.map((list, i) => {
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
