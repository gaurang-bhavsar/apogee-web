import { chromium } from "playwright-core";
import assert from "node:assert/strict";

import { once } from "node:events";
import { server } from "../server.mjs";

const browser = await chromium.launch({
  channel: process.env.CHROME_CHANNEL || undefined,
  headless: true,
});
try {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const host = "http://127.0.0.1:" + server.address().port;
  const page = await browser.newPage({
    permissions: ["clipboard-read", "clipboard-write"],
  });
  page.on("console", (msg) => console.log(msg.text().slice(0, 220)));
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("requestfailed", (r) =>
    console.log(r.url().split("?")[0], r.failure()),
  );

  await page.emulateMedia({ colorScheme: "dark", reducedMotion: "reduce" });
  await page.goto(host);
  assert.equal(
    (await page.request.get(host + "/extension.html")).status(),
    404,
  );
  const toggle = page.locator(".theme-toggle");
  assert.equal(await toggle.getAttribute("aria-pressed"), "true");
  await toggle.press("Enter");
  await page.reload();
  assert.equal(await toggle.getAttribute("aria-pressed"), "false");
  const ticket = page.locator(".slip");
  const serial = page.locator("#serial");
  for (const [selector, number] of [
    [".print", "02"],
    [".again", "03"],
    [".slip", "01"],
  ]) {
    await page.locator(selector).press("Enter");
    assert.equal(await serial.textContent(), number + " / 03");
  }
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const sun = page.locator(".setting-sun");
  const initialSun = await sun.boundingBox();
  await page.mouse.move(100, 200);
  await page.waitForFunction(
    (x) =>
      document.querySelector(".setting-sun").getBoundingClientRect().x < x - 20,
    initialSun.x,
  );
  assert(
    await page.evaluate(() => {
      function center(selector) {
        const bounds = document.querySelector(selector).getBoundingClientRect();
        return bounds.x + bounds.width / 2;
      }
      return Math.abs(center(".setting-sun") - center(".reflection")) < 1;
    }),
  );
  const box = await ticket.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 70, {
    steps: 8,
  });
  await page.mouse.up();
  await page.waitForFunction(
    () =>
      document.querySelector("#serial").textContent === "02 / 03" &&
      !document.querySelector(".press.busy"),
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForFunction(
    (x) =>
      Math.abs(
        document.querySelector(".setting-sun").getBoundingClientRect().x - x,
      ) < 1,
    initialSun.x,
  );
  const guides = page.locator(".shelf summary");
  assert.equal(await guides.count(), 5);
  for (const spine of await guides.all()) {
    await spine.press("Enter");
    assert(await page.locator("dialog").isVisible());
    assert.equal(await page.innerText("#guide-title"), await spine.innerText());
    await page.keyboard.press("Escape");
    assert(await spine.evaluate((el) => document.activeElement === el));
  }
  await page.locator(".launch").press("Enter");
  await page.waitForURL(host + "/studio.html");
  await page.locator("#points li").first().waitFor();
  for (const path of [
    "/index.html",
    "/docs/",
    "/changelog.html",
    "/404.html",
    "/",
    "/studio.html",
  ]) {
    await page.goto(host + path);
    assert.equal(
      await page
        .locator(
          'a[href*="extension.html"],a[href*="addons.mozilla.org"],a[href*="chromewebstore.google.com"]',
        )
        .count(),
      0,
    );
    assert.equal(await toggle.getAttribute("aria-pressed"), "false");
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      await page.evaluate(() => document.fonts.ready);
      for (const pressed of ["true", "false"]) {
        await toggle.press("Space");
        assert.equal(await toggle.getAttribute("aria-pressed"), pressed);
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          path + " overflows at " + width,
        );
      }
    }
  }
  await page.emulateMedia({ reducedMotion: "no-preference" });
  for (const [figure, number] of [
    [1, 2],
    [2, 3],
    [4, 6],
  ]) {
    await page.press("#expand-figure", "Enter");
    await page.locator("#large-figure").evaluate((img) => img.decode());
    assert.equal(await page.innerText("#figure-title"), "Figure " + figure);
    assert(
      (await page.getAttribute("#figure-page", "href")).endsWith(
        "#page=" + number,
      ),
    );
    await page.keyboard.press("Escape");
    await page.click("#next-figure");
  }
  assert.match(await page.innerText("#figure-label"), /Fig. 1 /);
  for (const mode of ["text", "url", "pdf"]) {
    await page.click("[data-tab=" + mode + "]");
    assert(await page.isHidden("#figure-preview"));
  }
  await page.click("#sample");
  async function checkComparison() {
    await page.click("#compare");
    const kept = await page.locator("#changes mark").allTextContents();
    const points = await page
      .locator("#points li")
      .evaluateAll((items) =>
        items.map((item) => item.firstChild.textContent.trim()),
      );
    assert.deepEqual(
      kept.map((line) => line.trim()),
      points,
    );
    assert.deepEqual(
      await page.locator("#matches button span").allTextContents(),
      points,
    );
    assert(
      await page.evaluate(() =>
        ["diff", "changes", "matches"].every((id) => {
          const el = document.getElementById(id);
          return el.scrollWidth <= el.clientWidth;
        }),
      ),
    );
    if (points.length > 1) {
      await page.keyboard.press("ArrowLeft");
      assert.equal(
        await page.textContent("#changes .active mark"),
        points.at(-1),
      );
      await page.keyboard.press("ArrowRight");
      assert.equal(await page.textContent("#changes .active mark"), points[0]);
      await page.locator("#matches button").last().press("Enter");
      assert.equal(
        await page.textContent("#changes .active mark"),
        points.at(-1),
      );
    }
    await page.check("#hide-cuts");
    await page.locator("#changes .kept button").first().press("Enter");
    assert.equal(
      await page.textContent("#matches [aria-pressed=true] span"),
      points[0],
    );
    assert.equal(await page.locator("#changes del:visible").count(), 0);
    await page.keyboard.press("Escape");
    assert.equal(await page.isVisible("#diff"), false);
  }
  // Use a controllable device voice so CI can check playback without OS audio.
  await page.addInitScript(() => {
    const speech = {
      voices: [
        { name: "Cloud", lang: "en-US", default: true, localService: false },
      ],
      getVoices() {
        return this.voices;
      },
      speak(u) {
        this.current = u;
        u.onstart();
      },
      cancel() {
        this.old = this.current;
        this.current = null;
      },
    };
    Object.defineProperty(window, "speechSynthesis", { value: speech });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      value: class {
        constructor(text) {
          this.text = text;
        }
      },
    });
  });
  await page.reload();
  await page.click("#read-aloud");
  assert.match(await page.innerText("#speech-status"), /No local voice/);
  assert(await page.evaluate(() => !speechSynthesis.current));
  await page.evaluate(() =>
    speechSynthesis.voices.push({
      name: "Device",
      lang: "en-US",
      localService: true,
    }),
  );
  await page.press("#read-aloud", "Enter");
  assert.equal(
    await page.evaluate(() => speechSynthesis.current.voice.name),
    "Device",
  );
  const sentence = await page.evaluate(() => speechSynthesis.current.text);
  assert.equal(
    sentence,
    await page
      .locator("#points li")
      .first()
      .evaluate((e) => e.firstChild.textContent.trim()),
  );
  await page.evaluate(() =>
    speechSynthesis.current.onboundary({
      name: "word",
      charIndex: speechSynthesis.current.text.indexOf(" ") + 1,
    }),
  );
  const offset = Number(await page.inputValue("#seek"));
  assert(offset > 0);
  await page.click("#read-aloud");
  assert.equal(await page.getAttribute("#read-aloud", "aria-label"), "Resume");
  await page.click("#read-aloud");
  assert.equal(
    await page.evaluate(() => speechSynthesis.current.text),
    sentence.slice(sentence.indexOf(" ") + 1),
  );
  await page.evaluate(() => speechSynthesis.old.onend());
  assert.equal(await page.getAttribute("#read-aloud", "aria-label"), "Pause");
  await page.click("#speech-rate");
  assert.equal(await page.evaluate(() => speechSynthesis.current.rate), 1.25);
  await page.press("#seek", "ArrowRight");
  assert.equal(Number(await page.inputValue("#seek")), offset + 1);
  await page.click("#restart");
  assert.equal(
    await page.evaluate(() => speechSynthesis.current.text),
    sentence,
  );
  await page.evaluate(() => {
    while (speechSynthesis.current) {
      const u = speechSynthesis.current;
      speechSynthesis.current = null;
      u.onend();
    }
  });
  assert.equal(await page.getAttribute("#read-aloud", "aria-label"), "Replay");
  await page.click("#read-aloud");
  await page.click("#go");
  assert.equal(await page.inputValue("#seek"), "0");
  assert.equal(await page.locator(".reading").count(), 0);
  const first = await page.innerText("#points");
  assert(first);
  await page.click("#copy");
  const paperCopy = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(paperCopy, /10\.1103\/PhysRevLett\.116\.061102/);
  const file = page.waitForEvent("download");
  await page.click("#download");
  const artifact = await file;
  const stream = await artifact.createReadStream();
  let exported = "";
  stream.setEncoding("utf8");
  for await (const chunk of stream) exported += chunk;
  assert.equal(exported, paperCopy);
  assert.equal(page.workers().length, 0);
  await checkComparison();
  await page.click("#go");
  assert.notEqual(await page.innerText("#points"), first);
  assert.equal(page.workers().length, 0);
  await page.click("#analyze");
  await page.waitForSelector("#analyze:enabled", { timeout: 110000 });
  assert.match(await page.innerText("#meta"), /Local AI|Keyword fallback/);
  console.log(await page.innerText("#meta"));
  await checkComparison();
  await page.click("#copy");
  assert.match(
    await page.evaluate(() => navigator.clipboard.readText()),
    /PhysRevLett/,
  );
  await page.click("[data-tab=text]");
  const sample =
    "A library lends gardening equipment. The pilot involved 400 families. Residents saved $28,000 by borrowing tools. A library lends gardening equipment. Volunteers now repair damaged equipment.";
  await page.fill("#paste", sample);
  async function run() {
    await page.click("#go");
    assert(await toggle.isEnabled());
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
    await checkComparison();
  }
  await run();
  assert.equal(await page.locator("#changes>div").count(), 5);
  await page.fill("#question", "How much money did residents save?");
  await page.press("#question", "Enter");
  await page.waitForSelector("#answers article");
  assert.match(await page.innerText("#answers"), /28,000/);
  await page.selectOption("#length", "3");
  assert.equal(await page.locator("#points li").count(), 2);
  assert.match(await page.innerText("#answers"), /28,000/);
  await checkComparison();
  await page.click("#copy");
  assert((await page.evaluate(() => navigator.clipboard.readText())).length);
  const pending = page.waitForEvent("download");
  await page.click("#download");
  assert.equal((await pending).suggestedFilename(), "apogee-summary.txt");
  await page.route("**/api/article", (route) =>
    route.fulfill({ json: { text: sample } }),
  );
  await page.click("[data-tab=url]");
  await page.fill("#address", "https://example.org/article");
  await run();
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
  await page.locator(".citation").first().press("Enter");
  assert(await page.locator("#source li:focus").count());
  await page.click("#sample");
  await page.locator(".citation").last().press("Enter");
  assert(await page.locator("#changes .kept:focus").count());
  await page.keyboard.press("Escape");
  await page.click("[data-tab=text]");
  await page.click("#clear");
  assert.equal(await page.inputValue("#paste"), "");
  assert(await page.isHidden("#output"));
  async function rejectSource(pattern) {
    await page.click("#go");
    await page.waitForSelector("#state.error");
    assert.match(await page.innerText("#state"), pattern);
    assert(await page.isHidden("#tools"));
    assert(await page.isEnabled("#go"));
  }
  await rejectSource(/readable text/);
  await page.fill("#paste", "Repeated sentence. ".repeat(1001));
  await rejectSource(/1,000/);
  await page.click("[data-tab=url]");
  await page.fill("#address", "not a URL");
  await rejectSource(/https/);
  await page.route("**/api/article", (r) =>
    r.fulfill({ status: 422, json: { error: "Not available" } }),
  );
  await page.fill("#address", "https://example.com/");
  await rejectSource(/Unable to read/);
  for (const [code, pattern] of [
    [500, /reader unavailable/],
    [413, /too large/],
    [504, /timed out/],
    [200, /Invalid article response/],
  ]) {
    await page.route(
      "**/api/article",
      (route) => route.fulfill({ status: code, json: {} }),
      { times: 1 },
    );
    await rejectSource(pattern);
  }
  await page.route(
    "https://en.wikipedia.org/w/api.php**",
    (route) => route.abort(),
    { times: 1 },
  );
  await page.route(
    "**/api/article",
    (route) => route.fulfill({ json: { text: sample } }),
    { times: 1 },
  );
  await page.fill("#address", "https://en.wikipedia.org/wiki/Nice");
  await page.press("#address", "Enter");
  await page.waitForSelector("#output");
  assert.match(await page.innerText("#points"), /library|families|equipment/i);

  await page.click("[data-tab=pdf]");
  await page.setInputFiles("#file", []);
  await rejectSource(/Select a PDF/);
  await page.setInputFiles("#file", {
    name: "broken.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("not a PDF"),
  });
  await rejectSource(/valid PDF/);
  await fixture.setContent(
    "<div style='background:blue;width:15px;height:15px'></div>",
  );
  await page.setInputFiles("#file", {
    name: "empty.pdf",
    mimeType: "application/pdf",
    buffer: await fixture.pdf(),
  });
  await rejectSource(/selectable text/);

  // A non-responding worker must not trap the user in the loading state.
  await page.route("**/model.js", (r) =>
    r.fulfill({
      contentType: "text/javascript",
      body: 'self.onmessage = () => self.postMessage({stage:"Loading AI",progress:42})',
    }),
  );
  await page.reload();
  await page.click("#analyze");
  await page.waitForFunction(() =>
    document.querySelector("#analyze").textContent.includes("42%"),
  );
  assert.equal(await page.getAttribute("#analyze", "aria-busy"), "true");
  assert.equal(
    await page.evaluate(
      () =>
        getComputedStyle(document.querySelector("#map"), "::after")
          .animationName,
    ),
    "scan-source",
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  assert.equal(
    await page.evaluate(
      () =>
        getComputedStyle(document.querySelector("#analyze"), "::before")
          .animationName,
    ),
    "none",
  );
  await page.click("#keywords");
  await page.waitForSelector("#analyze:enabled");
  assert.equal(await page.innerText("#analyze"), "Analyze with local AI");
  assert.match(await page.innerText("#meta"), /Keyword/);
  await page.click("[data-tab=text]");
  await page.fill("#paste", sample);
  await page.click("#go");
  await page.click("#keywords");
  assert.match(await page.innerText("#meta"), /Keyword/);
  await checkComparison();
  await page.fill("#question", "What about oranges?");
  await page.press("#question", "Enter");
  await page.waitForSelector("#answers article");
  assert.match(await page.innerText("#answers"), /No matching passage/);

  await page.click("[data-tab=pdf]");
  await page.setInputFiles("#file", "assets/GW150914.pdf");
  await page.click("#go");
  await page.click("#keywords", { timeout: 10000 });
  console.log(await page.innerText("#meta"));
  await checkComparison();
  let posts = 0;
  await page.route("**/api/explain", (route) => {
    if (route.request().method() === "GET")
      return route.fulfill({ json: { enabled: true } });
    posts++;
    assert.equal(route.request().postData(), null);
    assert.equal(route.request().headers()["x-apogee-paper"], "GW150914");
    return route.fulfill(
      posts === 1
        ? { status: 429, json: {} }
        : {
            json: {
              discovery: "Waves",
              evidence: "Two detectors",
              impact: "<strong>Plain text</strong>",
            },
          },
    );
  });
  await page.setViewportSize({ width: 320, height: 740 });
  await page.reload();
  await page.click("#explain");
  await page.waitForSelector("#state.error");
  assert(await page.isVisible("#points"));
  await page.click("#explain");
  await page.waitForSelector("#explanation");
  assert.match(await page.innerText("#explanation"), /<strong>Plain text/);
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  await checkComparison();
  await page.click("[data-tab=text]");
  assert(await page.isHidden("#explanation"));
  assert(await page.isHidden("#explain"));
  assert.equal(posts, 2);
  assert.deepEqual(errors, []);
  console.log(
    "All source modes, export, Q&A, error recovery and keyword fallback passed.",
  );
} finally {
  server.close();
  await browser.close();
}
