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

test("supports a local implementation even when the optional quality selector is missing",async()=>{
 let started=0;
 class Browser {
  static async available(o){assert.deepEqual(o,{langs:["en-US"],processLocally:true});return "available";}
  processLocally=false;
  start(){assert.equal(this.processLocally,true);started++;}
 }
 const c=createLocalSpeechCapture({Recognition:Browser,isGranted:()=>true,onSegment:()=>{}});
 assert.equal(await c.inspect(),"local_speech_ready");
 assert.equal(c.start({epoch:"test",track:localMic()}),true);
 assert.equal(started,1);
});
test("distinguishes missing local capability, unavailable language, and an installable pack",async()=>{
 let state="downloadable",installed=0;
 class Browser{
  static async available(){return state;}
  static async install(o){assert.equal(o.processLocally,true);installed++;state="available";return true;}
  processLocally=false;
  start(){assert.fail("installation should not start the microphone");}
 }
 const setup = Recognition=>createLocalSpeechCapture({Recognition,isGranted:()=>true,onSegment:()=>{}});
 assert.equal(await setup(undefined).inspect(),"local_speech_unsupported");
 const c=setup(Browser);
 assert.equal(await c.inspect(),"local_pack_required");
 assert.equal(installed,0);
 assert.equal(await c.installPack(),"local_speech_ready");
 assert.equal(installed,1);
 state="unavailable";
 assert.equal(await c.inspect(),"local_language_unavailable");
 state="downloading";
 assert.equal(await c.inspect(),"local_pack_downloading");
 Browser.install=async()=>false;
 assert.equal(await c.installPack(),"local_pack_install_failed");
});
