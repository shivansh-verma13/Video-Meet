// Review-only: selected local outbound track, no audio uploads and no remote
// fallback. A future caller must cancel on any room/roster/consent/mic change.
export function createLocalSpeechCapture({ Recognition, isGranted, onSegment, onStatus = () => {} }) {
  if (typeof isGranted !== "function" || typeof onSegment !== "function") {
    throw new TypeError("Capture callbacks required");
  }
  const ready = new Set();
  let active = null;
  const trackOk = (track) => track?.kind === "audio" && track.readyState === "live" &&
    track.enabled === true && !track.muted;
  function cancel() {
    const old = active;
    active = null;
    if (!old) return;
    old.track.removeEventListener?.("ended", cancel);
    old.track.removeEventListener?.("mute", cancel);
    try { old.recognition.abort(); } catch { /* already ended */ }
  }
  function localOptions(lang) {
    if (typeof Recognition !== "function" || typeof Recognition.available !== "function") return null;
    try {
      const check = new Recognition();
      if (!("processLocally" in check)) return null;
      return {langs:[lang],processLocally:true,...("quality" in check ? {quality:"conversation"} : {})};
    } catch { return null; }
  }
  async function inspect(lang = "en-US") {
    ready.delete(lang);
    const options=localOptions(lang);
    if(!options)return "local_speech_unsupported";
    try {
      const status=await Recognition.available(options);
      if(status==="available"){ready.add(lang);return "local_speech_ready";}
      if(status==="downloadable")return typeof Recognition.install==="function"?"local_pack_required":"local_pack_cannot_install";
      if(status==="downloading")return "local_pack_downloading";
      if(status==="unavailable")return "local_language_unavailable";
      return "local_speech_check_failed";
    } catch { return "local_speech_check_failed"; }
  }
  async function prepare(lang = "en-US") { return await inspect(lang)==="local_speech_ready"; }
  async function installPack(lang = "en-US") {
    const options=localOptions(lang);
    if(!options||typeof Recognition.install!=="function")return "local_pack_cannot_install";
    try {
      // Called directly from the explicit Install click. Do not await anything
      // before invoking the browser API; it can require user activation.
      if(await Recognition.install(options)!==true)return "local_pack_install_failed";
      return await inspect(lang);
    } catch { return "local_pack_install_failed"; }
  }
  function start({ epoch, track, lang = "en-US" }) {
    cancel();
    if (!ready.has(lang) || !trackOk(track) || typeof epoch !== "string" || !epoch ||
        isGranted(epoch) !== true) return false;
    try {
      const recognition = new Recognition();
      recognition.processLocally = true;
      if (recognition.processLocally !== true) return false;
      if ("quality" in recognition) {
        recognition.quality = "conversation";
        if (recognition.quality !== "conversation") return false;
      }
      recognition.lang = lang;
      recognition.continuous = true;
      recognition.interimResults = false;
      const current = { recognition, track };
      active = current;
      const stillAllowed = () => active === current && trackOk(track) && isGranted(epoch) === true;
      const streamId = globalThis.crypto.randomUUID();
      const seen = new Set();
      let tail = Promise.resolve();
      track.addEventListener?.("ended", cancel, { once: true });
      track.addEventListener?.("mute", cancel, { once: true });
      recognition.onresult = (event) => {
        if (!stillAllowed()) { if (active === current) cancel(); return; }
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          if (!result?.isFinal || seen.has(i)) continue;
          const text = result[0]?.transcript?.trim();
          if (!text || text.length > 1000) continue;
          if (seen.size >= 80) { cancel(); onStatus("limit_reached"); return; }
          const ordinal = seen.size;
          seen.add(i);
          tail = tail.then(() => stillAllowed() && onSegment({ epoch, streamId, ordinal, text }))
            .catch(() => { if (active === current) { cancel(); onStatus("ingest_failed"); } });
        }
      };
      recognition.onend = () => { void tail.then(() => {
        if (active === current) { cancel(); onStatus("ended"); }
      }); };
      recognition.onerror = () => { if (active === current) { cancel(); onStatus("unavailable"); } };
      recognition.start(track);
      return true;
    } catch { cancel(); onStatus("unavailable"); return false; }
  }
  return { inspect, prepare, installPack, start, cancel };
}
