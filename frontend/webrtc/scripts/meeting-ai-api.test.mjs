import assert from "node:assert/strict";
import { test } from "node:test";
import { loadVideoMeetConfig } from "../src/product-config.js";
import { createMeetingAiApi } from "../src/screening/meetingAiApi.js";

const origin = "http://127.0.0.1:7288";
const product = { mode: "product", callMode: "off", meetingAI: { enabled: true, mode: "fictional" } };
const response = value => new Response(JSON.stringify(value), { headers: { "Content-Type": "application/json" } });

test("existing product bootstrap never opens pilot on deploy, sample, or omitted flag", async () => {
  for (const [context, configuration, enabled] of [
    [origin, product, true],
    [origin, { ...product, meetingAI: { enabled: false, mode: "fictional" } }, false],
    [origin, { ...product, meetingAI: { enabled: true, mode: "live" } }, false],
    [origin, { mode: "portfolio" }, false],
    ["https://videomeeet.netlify.app", product, false],
    ["https://videomeet-portfolio-accounts.onrender.com", product, false],
    ["https://127.0.0.1.example.test", product, false],
  ]) {
    const props = await loadVideoMeetConfig({ origin: context, fetchImpl: () => response(configuration) });
    assert.equal(Boolean(props.meetingAi), enabled);
  }
});

test("pilot uses the account cookie, refuses redirect, and strips identities and transcript", async () => {
  const requests = [];
  const api = createMeetingAiApi({ origin, config: product, fetchImpl: async (url, args) => {
    requests.push({ url, args });
    if (url.endsWith("/status")) return response({ enabled: true, mode: "fictional", role: "host" });
    return response({ result: { saved: false } });
  } });
  assert.deepEqual(await api.status(), { enabled: true, mode: "fictional", role: "host" });
  await api.run("draft", { query: "   fictional decision    ", actor: "other", transcript: "must not send" });
  await api.run("approve", { proposalId: "fixture-1", approved: true, ownerId: "other" });
  await api.run("reject", { proposalId: "fixture-2", approved: true, notes: "must not send" });
  assert.deepEqual(requests.map(r => r.url), [
    "/auth/meeting-ai/status", "/auth/meeting-ai/draft", "/auth/meeting-ai/approve", "/auth/meeting-ai/reject",
  ]);
  assert.ok(requests.every(({ args }) => args.credentials === "same-origin" &&
    args.redirect === "error" && args.cache === "no-store" && !args.headers.Authorization));
  assert.deepEqual(JSON.parse(requests[1].args.body), { query: "fictional decision" });
  assert.deepEqual(JSON.parse(requests[2].args.body), { proposalId: "fixture-1", approved: true });
  assert.deepEqual(JSON.parse(requests[3].args.body), { proposalId: "fixture-2" });
});

test("HTTP/session failures and malformed results fail closed; no storage action", async () => {
  const configure = fetchImpl => createMeetingAiApi({ origin, config: product, fetchImpl });
  await assert.rejects(configure(() => new Response(null, {status: 401})).status());
  await assert.rejects(configure(() => response({enabled: true, mode: "fictional", role: "admin"})).status());
  await assert.rejects(configure(() => response({saved: true})).run("draft"));
  const client = configure(() => assert.fail("must fail before any fetch"));
  await assert.rejects(client.run("save"));
  await assert.rejects(client.run("../other"));
  await assert.rejects(client.run("approve", { proposalId: "../other", approved: true }));
  await assert.rejects(client.run("consent", { decision: "yes" }));
  await assert.rejects(client.run("approve", { proposalId: "draft-1", approved: false }));
  await assert.rejects(client.run("reject", { proposalId: "../other" }));
});
test("Ask sends only a trimmed question via the existing local signed-in route", async () => {
  const requests = [];
  const api = createMeetingAiApi({ origin, config: product, fetchImpl: async (url, args) => {
    requests.push({ url, args });
    return response({ result: { status: "no_answer", saved: false } });
  } });
  await assert.rejects(api.run("answer", { query: " " }));
  await assert.rejects(api.run("answer", { query: "x".repeat(251) }));
  assert.equal(requests.length, 0);
  const result = await api.run("answer", { query: "   What is the budget?   ", actor: "untrusted", transcript: "untrusted" });
  assert.equal(result.status, "no_answer");
  assert.equal(requests[0].url, "/auth/meeting-ai/answer");
  assert.equal(requests[0].args.credentials, "same-origin");
  assert.deepEqual(JSON.parse(requests[0].args.body), { query: "What is the budget?" });
});

test("fixture Notes is advertised only to the configured host and sends no transcript/account fields", async () => {
  const requests = [];
  let role = "host";
  const api = createMeetingAiApi({ origin, config: product, fetchImpl: async (url, args) => {
    requests.push({ url, args });
    return url.endsWith("/status")
      ? response({ enabled: true, mode: "fictional", role, notesRehearsal: true })
      : response({ result: { mode: "fictional", fixtureReceipt: true, saved: false, noteId: "fixture-note-1" } });
  } });
  assert.equal((await api.status()).notesRehearsal, true);
  role = "guest";
  assert.equal((await api.status()).notesRehearsal, undefined);
  await api.run("notes-export", { proposalId: "fictional-01", transcript: "must not send", owner: "other" });
  assert.equal(requests.at(-1).url, "/auth/meeting-ai/notes-export");
  assert.deepEqual(JSON.parse(requests.at(-1).args.body), {
    proposalId: "fictional-01", confirmation: "copy-fictional-follow-up",
  });
  await assert.rejects(api.run("notes-export", { proposalId: "../invalid" }));
});

test("published web calling remains configured and ignores a fictional AI flag", async () => {
  const config = { ...product, callMode: "public-pilot", relayMode: "public-pilot",
    signalingTransport: "websocket-ticket", signalingOrigin: "https://videomeet-portfolio-accounts.onrender.com" };
  const props = await loadVideoMeetConfig({ origin: "https://videomeeet.netlify.app",
    requireNetlifyAuth: true, allowPublicCalling: true, fetchImpl: () => response(config) });
  assert.equal(props.liveCallConfig.signalingUrl, config.signalingOrigin);
  assert.equal(props.meetingAi, undefined);
});
test("private hosted preview is admitted only at its exact dedicated HTTPS origin and exposes readiness safely", async () => {
  const privateOrigin = "https://videomeet-ai-staging.onrender.com";
  const stage = { ...product, meetingAI: {...product.meetingAI, deployment: "private-staging" } };
  for (const host of ["http://videomeet-ai-staging.onrender.com", privateOrigin + ".evil.test",
    "https://videomeeet.netlify.app", "https://videomeet-portfolio-accounts.onrender.com", origin]) {
    assert.equal(createMeetingAiApi({ origin:host, config:stage, fetchImpl:() => response(null) }), undefined);
  }
  const offline = { enabled:false, mode:"fictional", role:"host", reason:"atlas_not_configured" };
  const api = createMeetingAiApi({ origin:privateOrigin, config:stage, fetchImpl:() => response(offline) });
  assert.deepEqual(await api.status(),offline);
  const config = await loadVideoMeetConfig({origin:privateOrigin,fetchImpl:() => response(stage)});
  assert.equal(typeof config.meetingAi?.status,"function");
});

test("staging keyword rehearsal requires matching labeled status and results", async () => {
  const privateOrigin = "https://videomeet-ai-staging.onrender.com";
  const mode = "lexical-fixture";
  const stage = { ...product, meetingAI: {...product.meetingAI, deployment:"private-staging", evidenceMode:mode} };
  let payload = {enabled:true, mode:"fictional", role:"host"};
  const api = createMeetingAiApi({origin:privateOrigin,config:stage,fetchImpl:()=>response(payload)});
  await assert.rejects(api.status());
  payload = {...payload,evidenceMode:mode,notesRehearsal:true};
  assert.equal((await api.status()).evidenceMode,mode);
  assert.equal((await api.status()).notesRehearsal,undefined);
  payload = {result:{status:"no_answer"}};
  await assert.rejects(api.run("answer",{query:"fictional"}));
  payload = {...payload,evidenceMode:mode};
  assert.equal((await api.run("answer",{query:"fictional"})).status,"no_answer");
  await assert.rejects(api.run("notes-export",{proposalId:"fictional-01"}));
});

test("private real speech appears only on the exact tagged staging deployment", async () => {
  const privateOrigin="https://videomeet-ai-staging.onrender.com";
  const settings={...product,callMode:"private-ai-review",meetingAI:{...product.meetingAI,
    deployment:"private-staging",liveSpeech:"consented-local-v1"}};
  const local=await loadVideoMeetConfig({origin:privateOrigin,fetchImpl:()=>response(settings)});
  assert.equal(local.liveCallConfig.signalingUrl,privateOrigin);
  assert.equal(typeof local.liveCallConfig.transcriptReview.scope,"function");
  const copied=await loadVideoMeetConfig({origin,fetchImpl:()=>response(settings)});
  assert.deepEqual(copied.liveCallConfig,{signalingUrl:null});
  const off=await loadVideoMeetConfig({origin:privateOrigin,fetchImpl:()=>response({...settings,callMode:"off"})});
  assert.deepEqual(off.liveCallConfig,{signalingUrl:null});
});
