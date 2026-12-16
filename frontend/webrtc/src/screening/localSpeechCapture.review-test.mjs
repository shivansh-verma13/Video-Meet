import test from "node:test";
import assert from "node:assert/strict";
import { createLocalSpeechCapture } from "./localSpeechCapture.mjs";
class Recognition {
  static state = "available";
  static async available(options) {
    assert.equal(options.processLocally, true);
    assert.equal(options.quality, "conversation");
    return this.state;
  }
  processLocally = false;
  quality = "dictation";
  start(track) {
    this.constructor.last = this;
    assert.equal(this.processLocally, true);
    assert.equal(this.quality, "conversation");
    this.track = track;
  }
  abort() { this.aborted = true; }
}
const localMic = () => Object.assign(new EventTarget(), {
  kind: "audio", readyState: "live", enabled: true, muted: false,
});
const event = (text, isFinal = true) => ({
  resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal })],
});
const drained = () => new Promise(resolve => setImmediate(resolve));
test("requires local pack, current consent and a selected live mic", async () => {
  let allowed = false;
  const adapter = createLocalSpeechCapture({ Recognition, isGranted: () => allowed, onSegment: () => assert.fail() });
  Recognition.state = "downloadable";
  assert.equal(await adapter.prepare(), false);
  allowed = true;
  assert.equal(adapter.start({ epoch: "a", track: localMic() }), false);
  Recognition.state = "available";
  assert.equal(await adapter.prepare(), true);
  allowed = false;
  assert.equal(adapter.start({ epoch: "a", track: localMic() }), false);
  allowed = true;
  assert.equal(adapter.start({ epoch: "a", track: null }), false);
});
test("sends only final distinct text and drops queued data on revocation", async () => {
  let allowed = true;
  const sent = [];
  const capture = createLocalSpeechCapture({ Recognition, isGranted: () => allowed, onSegment: item => sent.push(item) });
  await capture.prepare();
  const track = localMic();
  assert.equal(capture.start({ epoch: "a", track }), true);
  const active = Recognition.last;
  assert.equal(active.track, track);
  active.onresult(event("interim", false));
  active.onresult(event("Fictional launch Thursday"));
  active.onresult(event("duplicate"));
  await drained();
  assert.equal(sent.length, 1);
  assert.equal(sent[0].text, "Fictional launch Thursday");
  active.onresult({ ...event("queued"), resultIndex: 1, results: [null, event("queued").results[0]] });
  allowed = false;
  capture.cancel();
  await drained();
  assert.equal(active.aborted, true);
  assert.equal(sent.length, 1);
});
