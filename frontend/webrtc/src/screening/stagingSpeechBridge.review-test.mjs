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
