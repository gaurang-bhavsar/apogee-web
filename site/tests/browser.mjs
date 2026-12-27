import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({
    permissions: ["clipboard-read", "clipboard-write"],
  });
  page.on("console", (msg) => console.log(msg.text().slice(0, 220)));
  page.on("pageerror", (e) => console.log(e.message));
  page.on("requestfailed", (r) =>
    console.log(r.url().split("?")[0], r.failure()),
  );
  await page.goto("http://127.0.0.1:4174");
  await page.click("#sample");
  const sample = await page.inputValue("#paste");
  async function run() {
    await page.click("#go");
    await page.waitForFunction(
      () => !document.querySelector("#go").disabled,
      null,
      { timeout: 100000 },
    );
    console.log(
      await page.innerText("#state"),
      await page.textContent("#meta"),
    );
    assert(await page.isVisible("#output"));
  }
  await run();
  await page.fill("#question", "How much money did residents save?");
  await page.press("#question", "Enter");
  await page.waitForSelector("#answers article");
  console.log(await page.innerText("#answers"));
  await page.click("#copy");
  assert((await page.evaluate(() => navigator.clipboard.readText())).length);
  const pending = page.waitForEvent("download");
  await page.click("#download");
  assert.equal((await pending).suggestedFilename(), "apogee-summary.txt");
  const fixture = await browser.newPage();
  await fixture.setContent("<p>" + sample + "</p>");
  const buffer = await fixture.pdf();
  await page.click("[data-tab=pdf]");
  await page.setInputFiles("#file", {
    name: "sample.pdf",
    mimeType: "application/pdf",
    buffer,
  });
  await run();
  await page.setViewportSize({ width: 375, height: 800 });
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  console.log("PDF, copy, download and mobile width passed");
} finally {
  await browser.close();
}
