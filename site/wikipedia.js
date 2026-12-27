// Request only the title. Revision links and other custom views use the normal reader.
export async function wikipediaText(link) {
  const match = /^([a-z][a-z0-9-]*)(?:\.m)?\.wikipedia\.org$/.exec(
    link.hostname,
  );
  if (!match || !link.pathname.startsWith("/wiki/") || link.search) return null;
  const title = decodeURIComponent(link.pathname.slice(6));
  if (!title || title.includes("|")) return null;
  const api = new URL("https://" + match[1] + ".wikipedia.org/w/api.php");
  api.search = new URLSearchParams({
    action: "query",
    prop: "extracts",
    explaintext: "1",
    titles: title,
    redirects: "1",
    format: "json",
    formatversion: "2",
    origin: "*",
  });
  const response = await fetch(api, {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return null;
  const page = (await response.json()).query?.pages?.[0];
  if (page?.ns !== 0 || !page.extract) return null;
  const text = page.extract
    .split(
      /^== (?:References|Notes|External links|See also|Further reading) ==$/im,
    )[0]
    .replace(/^=+ .*? =+$/gm, "")
    .trim();
  return text.length >= 40 ? text : null;
}
