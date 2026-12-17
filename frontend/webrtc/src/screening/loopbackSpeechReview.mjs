import { createFictionalSpeechBridge } from "./stagingSpeechBridge.mjs";

const id = v => typeof v === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(v);

// Review entry points may handle fictional data only. Do not import this into
// the public application. Closing the client aborts requests; it does not
// impersonate withdrawal. The server owns call membership and consent.
export function createLoopbackSpeechReview({
  explicitlyFictional = false, browserOrigin = globalThis.location?.origin,
  fetcher = globalThis.fetch, uuid,
} = {}) {
  try {
    const url = new URL(browserOrigin);
    if (explicitlyFictional !== true || url.origin !== browserOrigin ||
        url.protocol !== "http:" || url.hostname !== "127.0.0.1" ||
        typeof fetcher !== "function") return null;
  } catch { return null; }

  let scope = null, inFlight = null, closed = false;
  const write = (path, data, signal) => fetcher("/meeting-ai/speech/" + path, {
    method: "POST", credentials: "same-origin", cache: "no-store", redirect: "error", signal,
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
  });
  const bridge = createFictionalSpeechBridge({
    privateFictionalStaging: true, allowLoopbackRehearsal: true, stagingOrigin: browserOrigin,
    browserOrigin, fetcher, uuid, readVerifiedScope: () => scope,
  });

  const retire = () => {
    scope = null;
    inFlight?.abort();
    inFlight = null;
  };

  async function control(path, data) {
    if (closed || inFlight) return null;
    const prior = scope;
    retire();
    const controller = new AbortController();
    inFlight = controller;
    const isCurrent = () => !closed && inFlight === controller && !controller.signal.aborted;
    try {
      const response = await write(path, data, controller.signal);
      if (!response.ok || !isCurrent()) return null;
      const result = await response.json();
      if (path === "recap-consent") {
        if (!isCurrent() || result?.approved !== true || result.retentionHours !== 24) return null;
        scope = prior;
        return { retentionHours: result.retentionHours };
      }
      if (!isCurrent() || result?.fictional !== true || !id(result.roomId) || !id(result.epoch) ||
          typeof result.granted !== "boolean" || typeof result.consented !== "boolean" ||
          (result.consented && !result.granted) ||
          (path === "consent" && (result.roomId !== data.roomId ||
            (data.granted
              ? result.epoch !== data.epoch || !result.granted
              : result.epoch === data.epoch || result.granted || result.consented)))) return null;
      scope = { roomId: result.roomId, epoch: result.epoch, fictional: true,
        granted: result.granted, consented: result.consented };
      return { ...scope };
    } catch { return null; }
    finally { if (inFlight === controller) inFlight = null; }
  }

  return {
    current: () => scope && { ...scope },
    refresh: () => control("scope", {}),
    setConsent(granted, expected) {
      // The rendered room/epoch must match the last verified state. A
      // refresh or call switch cannot turn an old click into a new grant.
      if (!scope || expected?.roomId !== scope.roomId || expected?.epoch !== scope.epoch ||
          typeof granted !== "boolean") return Promise.resolve(null);
      return control("consent", { roomId: scope.roomId, epoch: scope.epoch, granted });
    },
    approveRecapRetention(expected) {
      if (!scope?.consented || expected?.roomId !== scope.roomId || expected?.epoch !== scope.epoch) {
        return Promise.resolve(null);
      }
      return control("recap-consent", { roomId: scope.roomId, epoch: scope.epoch, approveRetention: true });
    },
    openSpeech: onReceipt => bridge.open(onReceipt),
    openAnswer: () => bridge.openAnswer(),
    invalidate: retire,
    close() { closed = true; retire(); },
  };
}
