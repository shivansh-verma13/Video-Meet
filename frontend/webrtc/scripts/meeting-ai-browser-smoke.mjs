import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { extname, resolve, sep } from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.VIDEOMEET_PLAYWRIGHT_PACKAGE || "playwright");
let localChromium = {};
if (process.env.VIDEOMEET_CHROMIUM_PACKAGE) {
  const spare = require(process.env.VIDEOMEET_CHROMIUM_PACKAGE).default;
  localChromium = { executablePath: await spare.executablePath(),
    args: spare.args.filter(arg => !/^--(?:allow-running-insecure-content|disable-web-security)/.test(arg)) };
}
const browser = await chromium.launch(localChromium);
const root = resolve("vite-build");
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".ttf": "font/ttf", ".webp": "image/webp" };
const fixture = { proposalId: "review-fixture", title: "Courtyard review", body: "Confirm delivery on Friday.",
  sources: [{ meetingId: "fixture-meeting", segmentId: "fixture-3" }] };
const product = { mode: "product", callMode: "off", meetingAI: { enabled: true, mode: "fictional" } };

async function check({ origin, role, signedIn, path }, exercise) {
  const page = await browser.newPage({ serviceWorkers: "block" });
  const requests = [], errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === "/videomeet/config") return route.fulfill({ json: product });
    if (url.pathname === "/auth/session") {
      return route.fulfill({ json: signedIn ? { authenticated: true, user: { id: "fixture-owner", username: "fixture-owner" } } :
        { authenticated: false } });
    }
    if (url.pathname.startsWith("/auth/meeting-ai/")) {
      const action = url.pathname.split("/").at(-1);
      requests.push({ action, body: route.request().postDataJSON() });
      if (action === "status") return route.fulfill({ json: { enabled: Boolean(role), mode: "fictional", role } });
      if (action === "before" || action === "during") return route.fulfill({ json: { result: [
        { excerpt: "Friday delivery is the fictional fixture decision.", source: { ...fixture.sources[0], revision: 1 } },
      ] } });
      if (action === "draft") return route.fulfill({ json: { result: { status: "proposed", proposal: fixture, saved: false } } });
      if (action === "reject") return route.fulfill({ json: { result: { status: "rejected", saved: false } } });
      if (action === "approve") return route.fulfill({ json: { result: { status: "approved_for_preview", proposal: fixture, saved: false } } });
      return route.fulfill({ json: { result: null } });
    }
    const path = extname(url.pathname) ? resolve(root, "." + url.pathname) : resolve(root, "index.html");
    if (!path.startsWith(root + sep)) return route.fulfill({ status: 404 });
    try { return await route.fulfill({ body: await readFile(path), contentType: types[extname(path)] || "application/octet-stream" }); }
    catch (error) { if (error.code !== "ENOENT") throw error; return route.fulfill({ status: 404 }); }
  });
  try {
    await page.goto(origin + path);
    await exercise(page, requests);
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
}
try {
  const origin = "http://127.0.0.1:7288";
  const path = "/screening/my-workspace";
  await check({ origin, role: "host", signedIn: true, path }, async (page, requests) => {
    await page.getByRole("heading", { name: "Meeting AI pilot" }).waitFor();
    await page.getByRole("button", { name: "Allow fictional transcript" }).click();
    await page.getByRole("button", { name: "Start fictional meeting" }).click();
    await page.getByRole("button", { name: "Reveal next fixture segment" }).click();
    await page.getByLabel("Question about the fictional meeting").fill("When is delivery?");
    await page.getByRole("button", { name: "Find evidence from before the meeting" }).click();
    await page.getByText(/fixture-meeting.*fixture-3.*revision 1/).waitFor();
    await page.getByRole("button", { name: "Find evidence from this meeting" }).click();
    await page.getByText("Friday delivery is the fictional fixture decision.").waitFor();
    await page.getByRole("button", { name: "End fictional meeting" }).click();
    await page.getByRole("button", { name: "Draft a follow-up for review" }).click();
    await page.getByRole("heading", { name: fixture.title }).waitFor();
    assert.equal(requests.some(r => r.action === "approve" || r.action === "reject"), false);
    await page.getByRole("button", { name: "Reject draft" }).click();
    await page.getByText("Draft rejected. Nothing was saved or sent.").waitFor();
    assert.deepEqual(requests.at(-1).body, { proposalId: fixture.proposalId });
    await page.getByRole("button", { name: "Draft a follow-up for review" }).click();
    await page.getByRole("heading", { name: fixture.title }).waitFor();
    await page.getByRole("button", { name: "Approve preview only" }).click();
    await page.getByText("Approved for preview only. Nothing was saved.").waitFor();
    await page.getByRole("article", { name: "Approved follow-up preview" }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Approve preview only" }).count(), 0);
    assert.deepEqual(requests.map(r => r.action),
      ["status", "consent", "start", "advanceFixture", "before", "during", "end", "draft", "reject", "draft", "approve"]);
    assert.deepEqual(requests.at(-1).body, { proposalId: fixture.proposalId, approved: true });
  });
  await check({ origin, role: "host", signedIn: false, path }, async (page, requests) => {
    await page.getByLabel(/username/i).waitFor();
    assert.deepEqual(requests, []);
  });
  await check({ origin: "https://videomeeet.netlify.app", role: "host", signedIn: true, path }, async (page, requests) => {
    await page.getByRole("heading", { name: "My workspace" }).waitFor();
    assert.equal(await page.getByRole("heading", { name: "Meeting AI pilot" }).count(), 0);
    assert.deepEqual(requests, []);
  });
  console.log("Meeting AI workspace browser smoke passed with synthetic contract: owner flow, signed-out guard, hosted fail-off.");
} finally { await browser.close(); }
