// Review-only integration against the real VideoMeetBackend public-auth server.
// Build with npm run build:vite first. VIDEOMEET_AI_BACKEND points to its public-auth directory.
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:net";
import { createRequire } from "node:module";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.VIDEOMEET_PLAYWRIGHT_PACKAGE || "playwright");
const { createVideoMeetServer, readVideoMeetConfig } = await import(
  pathToFileURL(resolve(process.env.VIDEOMEET_AI_BACKEND, "server.js")));
const reserve = createServer().listen(0, "127.0.0.1");
await once(reserve, "listening");
const port = reserve.address().port;
await new Promise(complete => reserve.close(complete));
const origin = "http://127.0.0.1:" + port;
const directory = await mkdtemp(join(tmpdir(), "videomeet-ai-browser-"));
let browser, runtime;
const screenshots = process.env.VIDEOMEET_AI_SCREENSHOTS;
async function snapshot(page, filename) {
  if (!screenshots) return;
  await mkdir(screenshots, { recursive: true });
  await page.screenshot({ path: join(screenshots, filename), fullPage: true, animations: "disabled" });
}
try {
  const config = readVideoMeetConfig({ VIDEOMEET_AUTH_ENABLED: "true", VIDEOMEET_ALLOW_INSECURE_LOOPBACK: "true",
    VIDEOMEET_AUTH_ORIGIN: origin, VIDEOMEET_AUTH_DB_PATH: join(directory, "fictional.sqlite"),
    VIDEOMEET_UI_DIR: resolve("vite-build") });
  async function boot(options) {
    runtime = createVideoMeetServer(config, options);
    runtime.server.listen(port, "127.0.0.1");
    await once(runtime.server, "listening");
  }
  let localChromium = {};
  if (process.env.VIDEOMEET_CHROMIUM_PACKAGE) {
    const spare = require(process.env.VIDEOMEET_CHROMIUM_PACKAGE).default;
    localChromium = { executablePath: await spare.executablePath(),
      args: spare.args.filter(arg => !/^--(?:allow-running-insecure-content|disable-web-security)/.test(arg)) };
  }
  browser = await chromium.launch(localChromium);
  await boot();
  async function account(username) {
    const context = await browser.newContext({ serviceWorkers: "block" });
    await context.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const reply = await context.request.post(origin + "/auth/signup", {
      headers: { Origin: origin }, data: { username, password: "fictional fixture password only" },
    });
    assert.equal(reply.status(), 201);
    const id = (await reply.json()).user.id;
    return { id, page: await context.newPage() };
  }
  const host = await account("fixture-host");
  const guest = await account("fixture-guest");
  const other = await account("fixture-other");
  await runtime.close();
  runtime = null;
  const segment = (meetingId, segmentId, text) => ({ meetingId, segmentId, text });
  await boot({ meetingAIFixture: {
    ownerId: host.id, participants: [host.id, guest.id],
    prior: { ownerId: host.id, consent: "granted", dataset: "fictional", revision: 2,
      segments: [segment("past", "venue", "The venue shortlist had two names.")] },
    current: { dataset: "fictional", revision: 3,
      segments: [segment("today", "budget", "Action: verify funding before Friday.")] },
  } });
  const errors = [];
  for (const { page } of [host, guest, other]) {
    page.on("pageerror", error => errors.push(error.message));
    await page.goto(origin + "/screening/my-workspace");
    await page.getByRole("heading", { name: "My workspace" }).waitFor();
  }
  const otherStatus = await other.page.request.get(origin + "/auth/meeting-ai/status");
  assert.equal((await otherStatus.json()).enabled, false);
  assert.equal(await other.page.getByRole("heading", { name: "Meeting AI pilot" }).count(), 0);
  for (const { page } of [host, guest]) {
    await page.getByRole("heading", { name: "Meeting AI pilot" }).waitFor();
  }
  const button = (page, name) => page.getByRole("button", { name }).click();
  const query = (page, value) => page.getByLabel("Question about the fictional meeting").fill(value);
  await query(host.page, "venue");
  await button(host.page, "Find evidence from before the meeting");
  await host.page.getByText("past · venue · revision 2").waitFor();
  await snapshot(host.page, "VideoMeet-AI-01-Before.png");
  assert.equal(await guest.page.getByRole("button", { name: "Find evidence from before the meeting" }).count(), 0);
  await button(host.page, "Allow fictional transcript");
  await button(host.page, "Start fictional meeting");
  await host.page.getByText("This action is not available.", { exact: false }).waitFor();
  await button(guest.page, "Allow fictional transcript");
  await guest.page.getByText("Consent choice recorded.", { exact: false }).waitFor();
  await button(host.page, "Start fictional meeting");
  await query(guest.page, "What was the funding deadline?");
  await button(guest.page, "Ask transcript");
  await guest.page.getByText("No supporting excerpts in the revealed fictional transcript.").waitFor();
  await button(host.page, "Reveal next fixture segment");
  await host.page.getByText("The next fictional segment is available.").waitFor();
  await query(guest.page, "confirm budget");
  await button(guest.page, "Find evidence from this meeting");
  await guest.page.getByText("today · budget · revision 3").waitFor();
  await snapshot(guest.page, "VideoMeet-AI-02-During.png");
  await query(guest.page, "What funding before Friday?");
  const asked = guest.page.waitForRequest(req => req.method() === "POST" && req.url() === origin + "/auth/meeting-ai/answer");
  await button(guest.page, "Ask transcript");
  assert.deepEqual((await asked).postDataJSON(), { query: "What funding before Friday?" });
  const cited = guest.page.getByRole("article", { name: "Cited transcript answer" });
  await cited.getByText("Action: verify funding before Friday.", { exact: true }).waitFor();
  const source = cited.getByText("Meeting today · segment budget · revision 3", { exact: true });
  assert.equal(await source.isVisible(), false);
  await cited.getByText("Exact sources (1)", { exact: true }).click();
  await source.waitFor();
  await snapshot(guest.page, "VideoMeet-AI-Ask-cited.png");
  await query(guest.page, "Please send the funding recap");
  await button(guest.page, "Ask transcript");
  await guest.page.getByText("Ask is read-only.", { exact: false }).waitFor();
  assert.equal(await cited.count(), 0);
  await button(host.page, "End fictional meeting");
  await query(host.page, "confirm budget");
  await button(host.page, "Draft a follow-up for review");
  await host.page.getByRole("article", { name: "Follow-up draft" }).waitFor();
  await snapshot(host.page, "VideoMeet-AI-03-Follow-up-review.png");
  const rejectRequest = host.page.waitForRequest(request =>
    request.method() === "POST" && request.url() === origin + "/auth/meeting-ai/reject");
  await button(host.page, "Reject draft");
  const { proposalId } = (await rejectRequest).postDataJSON();
  assert.equal(typeof proposalId, "string");
  await host.page.getByText("Draft rejected. Nothing was saved or sent.").waitFor();
  assert.equal(await host.page.getByRole("article", { name: "Follow-up draft" }).count(), 0);
  const invalidApproval = await host.page.request.post(origin + "/auth/meeting-ai/approve", {
    headers: { Origin: origin }, data: { proposalId, approved: true },
  });
  assert.equal(invalidApproval.status(), 409, "rejected proposal cannot be approved later");
  await button(host.page, "Draft a follow-up for review");
  await host.page.getByRole("article", { name: "Follow-up draft" }).waitFor();
  await button(host.page, "Approve preview only");
  await host.page.getByText("Approved for preview only. Nothing was saved.").waitFor();
  await host.page.getByRole("article", { name: "Approved follow-up preview" }).waitFor();
  assert.equal(await host.page.getByRole("button", { name: "Approve preview only" }).count(), 0);
  await button(guest.page, "Revoke consent");
  await guest.page.getByText("Consent revoked.", { exact: false }).waitFor();
  await button(host.page, "Draft a follow-up for review");
  await host.page.getByText("This action is not available.", { exact: false }).waitFor();
  assert.deepEqual(errors, []);
  console.log("Actual browser → VideoMeet account sessions → fictional AI backend passed (owner, guest, unrostered account; consent, cited Ask with expanded exact sources, no-answer, read-only refusal, recap, rejection/replay denial, preview, revocation).");
} finally {
  await browser?.close();
  await runtime?.close();
  await rm(directory, { recursive: true, force: true });
}
