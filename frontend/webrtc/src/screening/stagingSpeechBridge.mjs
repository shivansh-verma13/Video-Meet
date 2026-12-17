const id = value => typeof value === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const same = (a, b) => a?.roomId === b?.roomId && a?.epoch === b?.epoch;

// Keep only text and exact citations. This transport cannot request or display
// tool executions or saved actions.
function citedResult(result, scope, revision) {
  if (result?.saved !== false || result.requiresApprovalForActions !== true ||
      !Array.isArray(result.actions) || result.actions.length) return null;
  if (!Array.isArray(result.body) || !Array.isArray(result.evidence)) return null;
  if (result.status === "no_answer" && !result.body.length && !result.evidence.length) {
    return { status: "no_answer", excerpts: [] };
  }
  if (result.status !== "cited_excerpts" || !result.body.length ||
      result.body.length > 3 || result.body.length !== result.evidence.length) return null;
  const excerptIds = new Set();
  const excerpts = [];
  for (let i = 0; i < result.body.length; i++) {
    const quote = result.body[i], evidence = result.evidence[i], ref = evidence?.ref;
    if (quote?.kind !== "transcript_quote" || typeof quote.text !== "string" ||
        !quote.text.trim() || quote.text.length > 1000 || !Array.isArray(quote.evidenceIds) ||
        quote.evidenceIds.length !== 1 || typeof evidence?.evidenceId !== "string" ||
        quote.evidenceIds[0] !== evidence.evidenceId || ref?.type !== "meetingSegment" ||
        ref.meetingId !== scope.roomId || ref.generation !== scope.epoch ||
        ref.revision !== revision || !id(ref.segmentId) || excerptIds.has(ref.segmentId)) return null;
    excerptIds.add(ref.segmentId);
    excerpts.push({ text: quote.text, citation: { roomId: scope.roomId, epoch: scope.epoch,
      revision, segmentId: ref.segmentId } });
  }
  return { status: "cited_excerpts", excerpts };
}

// This adapter is not mounted by the public app. The scope callback must
// reflect a server-authorized fictional call; the server rechecks every POST.
export function createFictionalSpeechBridge({
  privateFictionalStaging = false, stagingOrigin, browserOrigin = globalThis.location?.origin,
  readVerifiedScope, fetcher = globalThis.fetch, uuid = () => globalThis.crypto.randomUUID(),
  allowLoopbackRehearsal = false,
} = {}) {
  let canonical = false;
  try {
    const url = new URL(stagingOrigin);
    const transport = url.protocol === "https:" ||
      (allowLoopbackRehearsal === true && url.protocol === "http:" && url.hostname === "127.0.0.1");
    canonical = transport && url.origin === stagingOrigin && url.origin === browserOrigin;
  } catch { /* invalid target */ }
  if (privateFictionalStaging !== true || !canonical || typeof readVerifiedScope !== "function" ||
      typeof fetcher !== "function") return null;
  function current() {
    const s = readVerifiedScope();
    return s?.fictional === true && s?.consented === true && id(s.roomId) && id(s.epoch)
      ? { roomId: s.roomId, epoch: s.epoch } : null;
  }
  return {
    openAnswer() {
      const captured = current();
      if (!captured) return null;
      const controller = new AbortController();
      let inFlight = false;
      const ready = () => !controller.signal.aborted && same(captured, current());
      return {
        cancel: () => controller.abort(),
        async ask({ question, revision } = {}) {
          if (!ready() || inFlight || !Number.isSafeInteger(revision) || revision < 0 ||
              typeof question !== "string" || !question.trim() || question.length > 250) return null;
          inFlight = true;
          try {
            const response = await fetcher("/meeting-ai/speech/answer", {
              method: "POST", credentials: "same-origin", cache: "no-store", redirect: "error",
              signal: controller.signal, headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ ...captured, revision, question: question.trim() }),
            });
            if (response.ok !== true || !ready()) return null;
            const result = await response.json();
            return ready() ? citedResult(result, captured, revision) : null;
          } catch { return null; }
          finally { inFlight = false; }
        },
      };
    },
    open(onReceipt) {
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
            const stillAllowed = () => !controller.signal.aborted && same(captured, current());
            if (response.ok !== true || !stillAllowed()) return false;
            if (typeof onReceipt === "function") {
              const result = await response.json();
              if (!stillAllowed() || !id(result?.segmentId) ||
                  !Number.isSafeInteger(result?.revision) || result.revision < 0) return false;
              onReceipt({ revision: result.revision, segmentId: result.segmentId });
            }
            return true;
          } catch { return false; }
          finally { inFlight = false; }
        },
      };
    },
  };
}
