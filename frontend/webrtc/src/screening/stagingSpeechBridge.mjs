const id = value => typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const same = (a, b) => a?.roomId === b?.roomId && a?.epoch === b?.epoch;

// This adapter is not mounted by the public app. The scope callback must
// reflect a server-authorized fictional call; the server rechecks every POST.
export function createFictionalSpeechBridge({
  privateFictionalStaging = false, stagingOrigin, browserOrigin = globalThis.location?.origin,
  readVerifiedScope, fetcher = globalThis.fetch, uuid = () => globalThis.crypto.randomUUID(),
} = {}) {
  let canonical = false;
  try {
    const url = new URL(stagingOrigin);
    canonical = url.protocol === "https:" && url.origin === stagingOrigin && url.origin === browserOrigin;
  } catch { /* invalid target */ }
  if (privateFictionalStaging !== true || !canonical || typeof readVerifiedScope !== "function" ||
      typeof fetcher !== "function") return null;
  function current() {
    const s = readVerifiedScope();
    return s?.fictional === true && s?.consented === true && id(s.roomId) && id(s.epoch)
      ? { roomId: s.roomId, epoch: s.epoch } : null;
  }
  return {
    open() {
      const captured = current();
      if (!captured) return null;
      const streamId = uuid();
      if (!id(streamId)) return null;
      const controller = new AbortController();
      let inFlight = false;
      return {
        cancel: () => controller.abort(),
        async onSegment(segment) {
          if (controller.signal.aborted || inFlight || !same(captured, current()) ||
              segment?.epoch !== captured.epoch || !Number.isSafeInteger(segment?.ordinal) ||
              segment.ordinal < 0 || segment.ordinal > 999 || typeof segment?.text !== "string" ||
              !segment.text.trim() || segment.text.length > 1000) return false;
          inFlight = true;
          try {
            const response = await fetcher("/meeting-ai/speech/segments", {
              method: "POST", credentials: "same-origin", cache: "no-store", redirect: "error",
              signal: controller.signal, headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ ...captured, streamId, ordinal: segment.ordinal, text: segment.text }),
            });
            return response.ok === true && !controller.signal.aborted && same(captured, current());
          } catch { return false; }
          finally { inFlight = false; }
        },
      };
    },
  };
}
