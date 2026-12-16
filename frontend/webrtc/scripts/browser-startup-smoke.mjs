import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { extname, resolve, sep } from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require(resolve(process.env.RUNNER_TEMP, "videomeet-browser/node_modules/playwright"));
const browser = await chromium.launch();
const netlify = "https://videomeeet.netlify.app";
const pages = "https://shivansh-verma13.github.io";
const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
  ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg", ".woff2": "font/woff2" };

async function check({ directory, origin, url, config }, perform) {
  const page = await browser.newPage({ serviceWorkers: "block" });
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
    if (request.pathname === "/auth/session") return route.fulfill({ json: { authenticated: false } });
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
    await page.goto(url);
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
        await page.getByRole("heading", { name: /meet on video/i }).waitFor({ timeout: 3000 });
        assert.ok(requests() > 0, "account bootstrap still starts in the background");
        assert.equal(await page.getByText("Connecting to VideoMeet accounts…").count(), 0);
        await page.getByRole("link", { name: "Try a sample meeting" }).click();
        await page.getByRole("heading", { name: "Northline design review" }).waitFor({ timeout: 3000 });
        assert.equal(await page.locator("details.sr-brief[open]").count(), 0);
      } finally { releaseConfig(null); }
    });
  await check({ directory: "vite-build-auth", origin: netlify, url: netlify + "/",
    config: () => ({ mode: "product", callMode: "off", signupEnabled: true }) }, async (page) => {
    await page.getByRole("heading", { name: /meet on video/i }).waitFor();
    const account = page.getByRole("navigation", { name: "VideoMeet account" });
    await account.getByRole("link", { name: "Sign in" }).waitFor();
    assert.equal(await account.getByRole("link", { name: "Sign in" }).getAttribute("href"), "/screening/sign-in");
    assert.equal(await account.getByRole("link", { name: "Create account" }).getAttribute("href"), "/screening/sign-up");
    assert.equal(await page.getByRole("link", { name: "Join a live call" }).count(), 0);
    assert.equal(await page.getByRole("navigation", { name: "Sample screens" }).count(), 0);
    await page.getByRole("link", { name: "Try a sample meeting" }).click();
    await page.getByRole("heading", { name: "Northline design review" }).waitFor();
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
      await page.getByRole("heading", { name: /meet on video/i }).waitFor();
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
  console.log("Browser startup passed: account retry/sample, account forms (Netlify and direct), Netlify fallback, GitHub Pages.");
} finally {
  await browser.close();
}
