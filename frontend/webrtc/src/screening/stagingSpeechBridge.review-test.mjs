import assert from "node:assert/strict";
import test from "node:test";
import { createFictionalSpeechBridge } from "./stagingSpeechBridge.mjs";
const origin = "https://fictional-staging.example";
const approved = { roomId: "staging-room", epoch: "approved", fictional: true, consented: true };
const options = { privateFictionalStaging: true, browserOrigin: origin, stagingOrigin: origin, uuid: () => "sample-id" };
const utterance = { epoch: "approved", ordinal: 0, text: "Synthetic text" };

test("private staging is explicit and current consent is checked before every write", async () => {
  let scope = { ...approved, consented: false };
  const seen = [];
  const deps = { ...options, readVerifiedScope: () => scope,
    fetcher: async (...args) => { seen.push(args); return { ok: true }; } };
  assert.equal(createFictionalSpeechBridge({ ...deps, privateFictionalStaging: false }), null);
  assert.equal(createFictionalSpeechBridge({ ...deps, browserOrigin: "https://public.example" }), null);
  const bridge = createFictionalSpeechBridge(deps);
  assert.equal(bridge.open(), null);
  scope = approved;
  const stream = bridge.open();
  assert.equal(await stream.onSegment({ ...utterance, epoch: "expired" }), false);
  assert.equal(await stream.onSegment({ ...utterance, tenantId: "fixture-injection" }), true);
  const [[path, call]] = seen;
  assert.equal(path, "/meeting-ai/speech/segments");
  assert.equal(call.credentials, "same-origin");
  assert.equal(call.redirect, "error");
  assert.deepEqual(JSON.parse(call.body), { roomId: scope.roomId, streamId: "sample-id", ...utterance });
  scope = { ...approved, consented: false };
  assert.equal(await stream.onSegment(utterance), false);
  assert.equal(seen.length, 1);
});

test("cancel aborts in-flight writes and prevents future ones", async () => {
  let starts = 0;
  const bridge = createFictionalSpeechBridge({ ...options, readVerifiedScope: () => approved,
    fetcher: async (_, req) => { starts++; return new Promise((_, reject) =>
      req.signal.addEventListener("abort", () => reject(Error("cancelled")), { once: true })); },
  });
  const stream = bridge.open();
  const pending = stream.onSegment(utterance);
  assert.equal(await stream.onSegment(utterance), false);
  stream.cancel();
  assert.equal(await pending, false);
  assert.equal(await stream.onSegment(utterance), false);
  assert.equal(starts, 1);
});

const cited = {
  status: "cited_excerpts", saved: false, requiresApprovalForActions: true, actions: [],
  body: [{ kind: "transcript_quote", text: "Fictional launch is Thursday.", evidenceIds: ["ref"] }],
  evidence: [{ evidenceId: "ref", ref: { type: "meetingSegment", meetingId: approved.roomId,
    generation: approved.epoch, revision: 3, segmentId: "fictional-segment" } }],
};
const question = { question: "When is the fictional launch?", revision: 3 };

test("staging answers send only the verified scope and return exact citations", async () => {
  const calls = [];
  let reply = cited;
  const client = createFictionalSpeechBridge({ ...options, readVerifiedScope: () => approved,
    fetcher: async (...args) => { calls.push(args); return { ok: true, json: async () => reply }; },
  }).openAnswer();
  assert.equal(await client.ask({ ...question, revision: -1 }), null);
  assert.deepEqual(await client.ask({ ...question, roomId: "ignored" }), {
    status: "cited_excerpts", excerpts: [{ text: cited.body[0].text,
      citation: {roomId: approved.roomId, epoch: approved.epoch, revision: 3, segmentId: "fictional-segment"} }],
  });
  const [[path, request]] = calls;
  assert.equal(path, "/meeting-ai/speech/answer");
  assert.deepEqual(JSON.parse(request.body), { roomId: approved.roomId, epoch: approved.epoch, ...question });
  assert.equal(request.cache, "no-store");
  assert.equal(request.redirect, "error");
  reply = structuredClone(cited);
  reply.evidence[0].ref.revision = 2;
  assert.equal(await client.ask(question), null);
  reply = { ...cited, actions: [{ type: "save" }] };
  assert.equal(await client.ask(question), null);
  reply = { ...cited, status: "no_answer", body: [], evidence: [] };
  assert.deepEqual(await client.ask(question), { status: "no_answer", excerpts: [] });
});

test("staging answers drop responses if consent changes during parsing", async () => {
  let scope = approved, finish, parsing;
  const started = new Promise(resolve => { parsing = resolve; });
  const bridge = createFictionalSpeechBridge({ ...options, readVerifiedScope: () => scope,
    fetcher: async () => ({ok: true, json: () => new Promise(resolve => {
      finish = resolve; parsing();
    })}),
  });
  const client = bridge.openAnswer();
  const pending = client.ask(question);
  await started;
  assert.equal(await client.ask(question), null);
  scope = { ...approved, consented: false };
  assert.equal(bridge.openAnswer(), null);
  finish(cited);
  assert.equal(await pending, null);
  client.cancel();
  scope = approved;
  assert.equal(await client.ask(question), null);
});
