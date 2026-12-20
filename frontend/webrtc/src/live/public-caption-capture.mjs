const MANIFEST_PATH = "/caption-model/vosk-model-small-en-us-0.15/manifest.json";
const STARTUP_MS = 45000;

async function getModelArchive(signal) {
  const response = await fetch(MANIFEST_PATH, {signal, redirect: "error"});
  if (!response.ok) throw Error("Caption model unavailable");
  const {parts} = await response.json();
  if (!Array.isArray(parts) || parts.length !== 5) throw Error("Unexpected model parts");
  const chunks = await Promise.all(parts.map(async (part, index) => {
    if (part.name !== "part-" + index + ".bin" || !Number.isInteger(part.size) ||
        part.size <= 0 || part.size > 8 * 1024 * 1024 || !/^[0-9a-f]{64}$/.test(part.sha256)) {
      throw Error("Unexpected model part");
    }
    const partUrl = new URL(part.name, new URL(MANIFEST_PATH, location.origin));
    const result = await fetch(partUrl, {signal, redirect: "error"});
    if (!result.ok) throw Error("Caption model unavailable");
    const bytes = await result.arrayBuffer();
    const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
      .map(byte => byte.toString(16).padStart(2, "0")).join("");
    if (bytes.byteLength !== part.size || hash !== part.sha256) throw Error("Model part integrity failed");
    return bytes;
  }));
  return new Blob(chunks, {type: "application/gzip"});
}

// Vosk 0.0.8 stores its public model files in /vosk using the model URL as
// the directory key. Blob URLs change on every capture, so clean up the
// model-only cache while holding the origin lock after worker termination.
function clearModelCache() {
  return new Promise(resolve => {
    const request = indexedDB.deleteDatabase("/vosk");
    request.onsuccess = resolve;
    request.onerror = resolve;
  });
}

// Vosk's model archive and worker are same-origin static assets. Recognition
// only observes this call's existing, consent-approved outbound track.
export function createPublicCaptionCapture({
  isGranted, onSegment, onPartial = () => {}, onStatus = () => {},
}) {
  let active = null;
  function cancel() {
    const state = active;
    active = null;
    if (!state) return;
    clearTimeout(state.timeout);
    state.abort.abort();
    state.track.removeEventListener("ended", state.stopped);
    state.track.removeEventListener("mute", state.stopped);
    if (state.processor) state.processor.onaudioprocess = null;
    state.source?.disconnect();
    state.processor?.disconnect();
    // Vosk 0.0.8's public terminate sends a queued worker message. Terminate
    // the pinned underlying Worker immediately so pending model load/PCM work
    // cannot survive mute, withdrawal, hang-up, or a startup timeout.
    state.model?.worker?.terminate();
    if (state.modelUrl) URL.revokeObjectURL(state.modelUrl);
    state.releaseLock?.();
    void state.context?.close().catch(() => {});
    state.resolve(false);
  }

  function start({epoch, track, lang = "en-US"}) {
    cancel();
    const permittedTrack = () => track?.kind === "audio" &&
      track.readyState === "live" && track.enabled && !track.muted;
    if (lang !== "en-US" || typeof epoch !== "string" || !epoch || !permittedTrack() || !isGranted()) {
      return Promise.resolve(false);
    }
    return new Promise(resolve => {
      const state = {track, resolve, abort: new AbortController()};
      active = state;
      const allowed = () => active === state && permittedTrack() && isGranted();
      const fail = () => {
        if (active !== state) return;
        cancel();
        onStatus("unavailable");
      };
      state.stopped = fail;
      state.timeout = setTimeout(fail, STARTUP_MS);
      track.addEventListener("ended", state.stopped, {once: true});
      track.addEventListener("mute", state.stopped, {once: true});
      if (!navigator.locks) { fail(); return; }
      void navigator.locks.request("videomeet-vosk-model", {signal: state.abort.signal}, async lock => {
        if (!lock || !allowed()) { fail(); return; }
        const released = new Promise(done => { state.releaseLock = done; });
        try {
          // The AudioContext processes only the selected track. No mic access
          // request, remote audio, network recognizer, or recording is created.
          await clearModelCache();
          if (!allowed()) { if (active === state) cancel(); return; }
          const AudioContext = globalThis.AudioContext || globalThis.webkitAudioContext;
          state.context = new AudioContext();
          const resume = state.context.resume();
          const [{Model}, archive] = await Promise.all([import("vosk-browser"), getModelArchive(state.abort.signal), resume]);
          if (!allowed()) { if (active === state) cancel(); return; }
          state.modelUrl = URL.createObjectURL(archive);
          const model = new Model(state.modelUrl, -1);
          state.model = model;
          model.on("error", fail);
          model.worker.addEventListener("error", fail);
          model.worker.addEventListener("messageerror", fail);
          await Promise.race([
            new Promise((ready, reject) => model.on("load", event => event.result ? ready() : reject(Error("Model unavailable")))),
            released,
          ]);
          if (!allowed()) { if (active === state) cancel(); return; }
          const recognizer = new model.KaldiRecognizer(state.context.sampleRate);
          recognizer.on("result", event => {
            if (!allowed()) { if (active === state) cancel(); return; }
            if (event.result?.text?.trim()) onSegment({text: event.result.text});
          });
          recognizer.on("partialresult", event => {
            if (allowed()) onPartial(event.result?.partial || "");
          });
          state.source = state.context.createMediaStreamSource(new MediaStream([track]));
          state.processor = state.context.createScriptProcessor(4096, 1, 1);
          state.processor.onaudioprocess = event => {
            if (!allowed()) { cancel(); return; }
            try { recognizer.acceptWaveform(event.inputBuffer); } catch { fail(); }
          };
          state.source.connect(state.processor);
          // Its output remains silent. Connecting it starts the processing clock.
          state.processor.connect(state.context.destination);
          clearTimeout(state.timeout);
          resolve(true);
          await released;
        } catch { fail(); } finally {
          if (state.model) await clearModelCache();
        }
      }).catch(fail);
    });
  }

  return {start, cancel};
}
