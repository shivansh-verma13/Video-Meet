import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createServer} from "vite";
import {pathToFileURL} from "node:url";

const {PLAYWRIGHT_ENTRY, CHROME_BIN, CAPTION_WAV, CAPTION_EXPECTED} = process.env;
assert(PLAYWRIGHT_ENTRY && CHROME_BIN && CAPTION_WAV && CAPTION_EXPECTED,
  "Set PLAYWRIGHT_ENTRY, CHROME_BIN, CAPTION_WAV, and CAPTION_EXPECTED for a fictional speech clip.");
const {chromium} = await import(pathToFileURL(PLAYWRIGHT_ENTRY).href);
const clip = await readFile(CAPTION_WAV);
const server = await createServer({server: {host: "127.0.0.1", port: 43192, strictPort: true}});
await server.listen();
const browser = await chromium.launch({executablePath: CHROME_BIN, headless: true});
try {
  const context = await browser.newContext();
  const page = await context.newPage();
  if (process.env.CAPTION_CPU_THROTTLE) {
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", {rate: Number(process.env.CAPTION_CPU_THROTTLE)});
  }
  await page.route("**/fictional-caption.wav", route => route.fulfill({body: clip, contentType: "audio/wav"}));
  await page.goto("http://127.0.0.1:43192/review/caption-runtime-fixture.html");
  for (let run = 0; run < 2; run++) {
    await page.click("#start");
    await page.waitForFunction(n => timings.length > n, run, {timeout: 50000});
    const timing = await page.evaluate(() => timings.at(-1));
    assert(timing.ok, "Caption startup failed");
    console.log("Model startup", timing.ms, "ms");
    const previous = await page.evaluate(() => results.length);
    await page.waitForFunction(({expected, previous}) =>
      results.slice(previous).some(text => text.includes(expected)),
    {expected: CAPTION_EXPECTED, previous}, {timeout: 25000});
    const unrelated = await context.newPage();
    await unrelated.bringToFront();
    await page.waitForTimeout(500);
    await page.bringToFront();
    await unrelated.close();
    await page.evaluate(() => mute());
    await page.waitForTimeout(500);
    const mutedCount = await page.evaluate(() => results.length);
    await page.waitForTimeout(1000);
    assert.equal(await page.evaluate(() => results.length), mutedCount, "Muted capture continued");
    assert.equal(await page.evaluate(() => window.stop()), "live", "Capture stopped the caller-owned track");
  }
  console.log("Cold/warm fictional speech, tab switching, mute and cancellation passed.");
} finally {
  await browser.close();
  await server.close();
}
