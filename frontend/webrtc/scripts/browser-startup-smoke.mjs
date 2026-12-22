import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { extname, resolve, sep } from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require(resolve(process.env.RUNNER_TEMP, "videomeet-browser/node_modules/playwright"));
const browser = await chromium.launch(process.env.VIDEOMEET_TEST_CHROMIUM
  ? { executablePath: process.env.VIDEOMEET_TEST_CHROMIUM } : {});
const evidenceDir = process.env.VIDEOMEET_LOADING_EVIDENCE;
if (evidenceDir) await mkdir(evidenceDir, { recursive: true });
const evidence = (page, name) => evidenceDir && page.screenshot({ path: resolve(evidenceDir, name + ".png"), fullPage: true });
const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};
const netlify = "https://videomeeet.netlify.app";
const pages = "https://shivansh-verma13.github.io";
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
  ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg", ".woff2": "font/woff2" };

async function check({ directory, origin, url, config, session, login, sampleImage, prepare, viewport, reducedMotion }, perform) {
  const page = await browser.newPage({ serviceWorkers: "block", viewport, reducedMotion });
  await prepare?.(page);
  const errors = [];
  let requests = 0;
  const root = resolve(directory);
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", async route => {
    const request = new URL(route.request().url());
    // Serve the real built bundle under a first-party origin without making a hosted request.
    if (request.origin !== origin) return route.abort();
    if (request.pathname === "/videomeet/config") {
      requests++;
      const response = await config?.(requests);
      return response ? route.fulfill({ json: response }) : route.fulfill({ status: 503, body: "Waking up" });
    }
    if (request.pathname === "/auth/session") return route.fulfill({ json: session ? await session() : { authenticated: false } });
    if (request.pathname === "/auth/login" && login) return route.fulfill(await login());
    if (request.pathname.endsWith(".webp") && request.pathname.includes("sample-maya") && sampleImage) {
      const response = await sampleImage();
      if (response) return route.fulfill(response);
    }
    const localPath = request.pathname.replace(/^\/Video-Meet(?=\/)/, "");
    const extension = extname(localPath);
    const file = extension ? resolve(root, "." + localPath) : resolve(root, "index.html");
    if (!file.startsWith(root + sep)) return route.fulfill({ status: 404 });
    try {
      return await route.fulfill({ contentType: mime[extname(file)] || "application/octet-stream", body: await readFile(file) });
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      return route.fulfill({ status: 404 });
    }
  });
  try {
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await perform(page, () => requests);
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
}

try {
  await check({ directory: "vite-build-auth", origin: netlify, url: netlify + "/screening/sign-in" },
    async (page, requests) => {
      const retry = page.getByRole("button", { name: "Retry connection" });
      await retry.waitFor();
      const attempts = requests();
      await retry.click();
      await retry.waitFor();
      assert.ok(requests() > attempts, "retry must fetch config again");
      await page.getByRole("link", { name: "Open sample" }).click();
      await page.waitForURL("**/screening/room");
      await page.getByRole("heading").first().waitFor();
    });
  await check({ directory: "vite-build-auth", origin: netlify, url: netlify + "/screening/sign-in",
    config: () => ({ mode: "product", callMode: "off", signupEnabled: true }) }, async (page, requests) => {
    await page.getByLabel(/username/i).waitFor();
    assert.ok(requests() > 0);
  });
  let releaseConfig;
  const coldConfig = new Promise(resolve => { releaseConfig = resolve; });
  await check({ directory: "vite-build-auth", origin: netlify, url: netlify + "/", config: () => coldConfig },
    async (page, requests) => {
      try {
        await page.getByRole("heading", { name: /a meeting you can actually use/i }).waitFor({ timeout: 3000 });
        assert.ok(requests() > 0, "account bootstrap still starts in the background");
        // The landing stays usable and only notes, without blocking, that calling options are on the way.
        await page.getByRole("status").filter({ hasText: "Calling options will appear here." }).waitFor({ timeout: 3000 });
        assert.equal(await page.getByText(/Live calling isn.t available/).count(), 0);
        await page.getByRole("link", { name: "Explore the sample" }).click();
        await page.getByRole("heading", { name: "After Hours: Gallery Opening" }).waitFor({ timeout: 3000 });
        assert.equal(await page.locator("details.sr-brief[open]").count(), 0);
      } finally { releaseConfig(null); }
    });
  await check({ directory: "vite-build-auth", origin: netlify, url: netlify + "/",
    config: () => ({ mode: "product", callMode: "off", signupEnabled: true }) }, async (page) => {
    await page.getByRole("heading", { name: /a meeting you can actually use/i }).waitFor();
    const account = page.getByRole("navigation", { name: "VideoMeet account" });
    await account.getByRole("link", { name: "Sign in" }).waitFor();
    assert.equal(await account.getByRole("link", { name: "Sign in" }).getAttribute("href"), "/screening/sign-in");
    assert.equal(await account.getByRole("link", { name: "Create account" }).getAttribute("href"), "/screening/sign-up");
    assert.equal(await page.getByRole("link", { name: /start a room|join a live call/i }).count(), 0);
    assert.equal(await page.getByRole("navigation", { name: "Sample screens" }).count(), 0);
    await page.getByRole("link", { name: "Explore the sample" }).click();
    await page.getByRole("heading", { name: "After Hours: Gallery Opening" }).waitFor();
    assert.equal(await page.locator("details.sr-brief[open]").count(), 0);
    assert.equal(await page.getByRole("navigation", { name: "Sample screens" }).count(), 0);
  });
  const render = "https://videomeet-portfolio-accounts.onrender.com";
  await check({ directory: "vite-build-direct", origin: render, url: render + "/screening/sign-in",
    config: () => ({ mode: "product", callMode: "off", signupEnabled: true }) }, async (page, requests) => {
    await page.getByLabel(/username/i).waitFor();
    assert.ok(requests() > 0);
  });
  await check({ directory: "vite-build-fallback", origin: netlify, url: netlify + "/" },
    async (page, requests) => {
      await page.getByRole("heading", { name: /a meeting you can actually use/i }).waitFor();
      await page.getByRole("link", { name: "Create account / Sign in" }).click();
      await page.waitForURL("**/screening/sign-in");
      await page.getByRole("heading", { name: "Create an account or sign in" }).waitFor();
      await page.locator('a[href="https://videomeet-portfolio-accounts.onrender.com/screening/sign-in"]').first().waitFor();
      assert.equal(requests(), 0);
    });
  await check({ directory: "vite-build-pages", origin: pages, url: pages + "/Video-Meet/#/screening/room" },
    async (page, requests) => {
      await page.getByRole("heading").first().waitFor();
      assert.match(page.url(), /#\/screening\/room$/);
      assert.equal(requests(), 0);
    });
  // The public landing must not inherit the account wait, and the
  // optional sample image can fail without blocking the fictional meeting.
  const delayedImage = deferred();
  const imageConfig = deferred();
  await check({
    directory: "vite-build-auth", origin: netlify, url: netlify + "/", config: () => imageConfig.promise,
    sampleImage: () => delayedImage.promise, viewport: { width: 390, height: 844 }, reducedMotion: "reduce",
  }, async page => {
    try {
      await page.getByRole("heading", { name: /a meeting you can actually use/i }).waitFor();
      assert.equal(await page.locator(".vm-inline-loading").count(), 0);
      await page.getByRole("link", { name: "Explore the sample" }).click();
      const pending = page.getByRole("status").filter({ hasText: "Loading sample image…" });
      await pending.waitFor();
      const join = page.getByRole("link", { name: "Join meeting" });
      assert.ok(await join.isVisible());
      assert.equal(await pending.locator(".vm-loading-mark").evaluate(mark => getComputedStyle(mark).animationName), "none");
      const image = page.getByRole("img", { name: /illustrative sample meeting still/i });
      assert.equal(await image.getAttribute("width"), "1400");
      assert.equal(await image.getAttribute("height"), "933");
      await evidence(page, "VideoMeet-sample-image-mobile");
      delayedImage.resolve({ status: 404, body: "Missing sample fixture" });
      await page.getByRole("status").filter({ hasText: "Sample image unavailable." }).waitFor();
      assert.ok(await join.isVisible());
    } finally {
      delayedImage.resolve({ status: 404 });
      imageConfig.resolve(null);
    }
  });
  const configWait = deferred();
  const sessionWait = deferred();
  const loginWait = deferred();
  await check({
    directory: "vite-build-auth", origin: netlify, url: netlify + "/screening/sign-in",
    config: () => configWait.promise, session: () => sessionWait.promise, login: () => loginWait.promise,
    viewport: { width: 980, height: 820 },
  }, async page => {
    try {
      await page.getByRole("status").filter({ hasText: "Connecting to VideoMeet accounts…" }).waitFor();
      assert.ok(await page.getByRole("link", { name: "Open sample" }).isVisible());
      await evidence(page, "VideoMeet-account-bootstrap");
      configWait.resolve({ mode: "product", callMode: "off", signupEnabled: true });
      await page.getByRole("status").filter({ hasText: "Checking your VideoMeet session…" }).waitFor();
      sessionWait.resolve({ authenticated: false });
      const username = page.getByLabel("Username");
      await username.fill("fixture-user");
      await page.getByLabel("Password").fill("fictional password");
      await page.getByRole("button", { name: "Sign in to VideoMeet" }).click();
      await page.getByRole("status").filter({ hasText: "Checking your username and password…" }).waitFor();
      assert.equal(await username.inputValue(), "fixture-user");
      assert.ok(await page.getByRole("button", { name: "Signing in…" }).isDisabled());
      await evidence(page, "VideoMeet-sign-in-progress");
      loginWait.resolve({ status: 401, body: "Synthetic unauthorized" });
      await page.getByRole("alert").filter({ hasText: "Couldn’t sign in to VideoMeet." }).waitFor();
      assert.equal(await page.getByText("Checking your username and password…").count(), 0);
    } finally {
      configWait.resolve(null);
      sessionWait.resolve({ authenticated: false });
      loginWait.resolve({ status: 401 });
    }
  });
  await check({
    directory: "vite-build-direct", origin: render, url: render + "/screening/live",
    config: () => ({ mode: "product", callMode: "on", signupEnabled: false }),
    session: () => ({ authenticated: true, user: { id: "fixture-id", username: "fixture" } }),
    prepare: page => page.addInitScript(() => {
      Object.defineProperty(navigator, "mediaDevices", { configurable: true,
        value: { getUserMedia: () => Promise.resolve(new MediaStream()) } });
    }),
    viewport: { width: 980, height: 820 },
  }, async page => {
    await page.getByRole("button", { name: "Start camera and microphone" }).click();
    const tile = page.getByRole("region", { name: "Video stage" }).getByRole("status");
    await tile.filter({ hasText: "Connecting to the call server." }).waitFor();
    assert.equal(await tile.evaluate(element => getComputedStyle(element).position), "absolute");
    assert.equal(await page.getByText("Call connected.", { exact: true }).count(), 0);
    assert.ok(await page.getByRole("button", { name: "Stop live setup" }).isVisible());
    await evidence(page, "VideoMeet-call-connecting");
    await page.getByRole("button", { name: "Stop live setup" }).click();
    assert.equal(await page.getByText("Connecting to the call server.").count(), 0);
  });
  console.log("Browser startup/loading passed: independent public sample and asset fallback, account bootstrap/sign-in, live call tile, deployment routes.");
} finally {
  await browser.close();
}
