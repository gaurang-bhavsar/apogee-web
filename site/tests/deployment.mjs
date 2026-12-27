// Real network smoke test. Pass the public deployment origin to check Vercel.
import assert from "node:assert/strict";
import { once } from "node:events";
import { chromium } from "playwright-core";
import { server } from "../server.mjs";
let base = process.argv[2];
if (!base) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  base = "http://127.0.0.1:" + server.address().port;
}
const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || undefined,
});
const page = await browser.newPage({ baseURL: base });
const failures = [];
async function check(name, run) {
  try {
    await run();
    console.log("PASS", name);
  } catch (e) {
    failures.push(name + ": " + e.message.slice(0, 240));
  }
}
try {
  page.on("pageerror", (error) => failures.push(error.message));
  page.on("response", (r) => {
    if (
      r.status() >= 400 &&
      ["script", "stylesheet", "image", "font"].includes(
        r.request().resourceType(),
      )
    )
      failures.push(r.status() + " " + r.url().split("?")[0]);
  });
  for (const path of [
    "/index.html",
    "/docs/",
    "/changelog.html",
    "/missing/nested",
    "/",
    "/studio.html",
  ]) {
    await check(path, async () => {
      const response = await page.goto(path);
      assert.equal(response.status(), path.startsWith("/missing") ? 404 : 200);
      await page.evaluate(() => document.fonts.ready);
      assert(await page.locator(".theme-toggle").isVisible());
      assert(
        await page.evaluate(() =>
          [...document.images].every(
            (image) => image.loading === "lazy" || image.naturalWidth > 0,
          ),
        ),
      );
    });
  }
  await check("retired extension page", async () => {
    assert.equal((await page.request.get("/extension.html")).status(), 404);
  });
  await check("Groq configuration", async () => {
    const r = await page.request.get("/api/explain");
    assert.equal(r.status(), 200);
    assert.equal(typeof (await r.json()).enabled, "boolean");
  });
  await check("article function startup", async () => {
    const r = await page.request.get("/api/article");
    assert.equal(r.status(), 405);
    assert.equal(r.headers().allow, "POST");
  });
  await check("real HTML extraction", async () => {
    const r = await page.request.post("/api/article", {
      data: { url: "https://www.w3.org/Provider/Style/URI.html" },
    });
    assert.equal(r.status(), 200);
    assert.match((await r.json()).text, /cool URI/i);
  });
  async function summary(pattern) {
    await page.click("#go");
    await page.waitForSelector("#go:enabled", { timeout: 110000 });
    assert(await page.isVisible("#output"), await page.innerText("#state"));
    assert.match(await page.innerText("#points"), pattern);
    console.log(await page.innerText("#meta"));
    await page.click("#compare");
    assert.equal(
      await page.locator("#changes mark").count(),
      await page.locator("#points li").count(),
    );
    await page.keyboard.press("Escape");
  }
  await check("text and local model", async () => {
    await page.click("[data-tab=text]");
    await page.fill(
      "#paste",
      "The library lends equipment to families. The library serves nine towns. Equipment loans save families money.",
    );
    await summary(/library|equipment/i);
    assert.match(await page.innerText("#meta"), /Local AI/);
  });
  await check("PDF and worker", async () => {
    const doc = await browser.newPage();
    await doc.setContent(
      "<p>Telescopes reveal distant stars. Scientists study stars with sensitive telescopes. These telescopes capture faint light.</p>",
    );
    await page.click("[data-tab=pdf]");
    await page.setInputFiles("#file", {
      name: "stars.pdf",
      mimeType: "application/pdf",
      buffer: await doc.pdf(),
    });
    await doc.close();
    await summary(/telescopes/i);
  });
  for (const name of ["Nice", "India"]) {
    await check("Wikipedia " + name, async () => {
      await page.click("[data-tab=url]");
      await page.fill("#address", "https://en.wikipedia.org/wiki/" + name);
      await summary(new RegExp(name, "i"));
    });
  }
} finally {
  await browser.close();
  server.close();
}
if (failures.length) {
  console.error(failures.join("\n"));
  process.exitCode = 1;
}
