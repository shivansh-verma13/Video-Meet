// Thin adapter between the UI and the backend's call-link contract (plan: backend-plan.md, sections A and B;
// server docs: VideoMeetBackend/public-auth/CALL-ROOMS.md). Every server-facing name lives here, so if the
// backend changes a path, event name or field, this is the only file to adjust.

export const CALLS_PATH = "/videomeet/calls";
export const ROOM_EVENTS = { join: "joinroom", peer: "roompeer", closed: "roomclosed" };
const CALL_ID = /^[A-Za-z0-9_-]{22}$/;

export const isCallId = value => typeof value === "string" && CALL_ID.test(value);

// Accepts a bare ID or a pasted link (".../screening/live?call=<id>") and returns the ID, or "".
export function parseCallId(input) {
  const text = typeof input === "string" ? input.trim() : "";
  if (isCallId(text)) return text;
  try {
    const id = new URL(text).searchParams.get("call");
    return isCallId(id) ? id : "";
  } catch {
    return "";
  }
}

export const callLink = (origin, base, callId) => origin + base + "/live?call=" + callId;

// POST /videomeet/calls with the session cookie. Resolves to { callId, expiresAt }; rejects with
// an Error whose `code` is one of: sign_in_required, rate_limited, calls_unavailable, refused, failed.
export async function createCallRoom(signal, fetchImpl = (...args) => window.fetch(...args)) {
  let res;
  try {
    res = await fetchImpl(CALLS_PATH, { method: "POST", credentials: "same-origin", cache: "no-store", redirect: "error", signal, headers: { Accept: "application/json" } });
  } catch {
    throw Object.assign(new Error("Could not reach the call service."), { code: "failed" });
  }
  if (!res.ok) {
    const codes = { 401: "sign_in_required", 403: "refused", 429: "rate_limited", 503: "calls_unavailable" };
    throw Object.assign(new Error("Could not create the call."), { code: codes[res.status] ?? "failed" });
  }
  let data;
  try { data = await res.json(); } catch { data = null; }
  if (!isCallId(data?.callId)) throw Object.assign(new Error("Unexpected call response."), { code: "failed" });
  return { callId: data.callId, expiresAt: Number.isSafeInteger(data.expiresAt) ? data.expiresAt : null };
}

export const createCallMessage = code => ({
  sign_in_required: "Sign in again, then start the call.",
  rate_limited: "You’ve started a lot of calls recently. Wait a while, then try again.",
  calls_unavailable: "Calls are busy right now. Try again in a moment.",
  refused: "Live calls aren’t available from here.",
}[code] ?? "Couldn’t start the call. Check your connection and try again.");

// joinroom ack: { ok:true, role, expiresAt, peer:null|{name,present} } | { ok:false, reason }
export function readJoinAck(ack) {
  if (ack?.ok === true) {
    return {
      status: ack.peer?.present ? "here" : "waiting",
      role: ack.role === "host" ? "host" : "guest",
      expiresAt: Number.isSafeInteger(ack.expiresAt) ? ack.expiresAt : null,
      peerName: typeof ack.peer?.name === "string" ? ack.peer.name : "",
      peerPresent: Boolean(ack.peer?.present),
    };
  }
  return { status: ack?.reason === "busy" ? "busy" : "unavailable", peerPresent: false };
}

// roompeer: { callId, name, present }
export const readPeerEvent = event => ({ name: typeof event?.name === "string" ? event.name : "", present: event?.present === true });
// roomclosed: { callId, reason: "ended" | "expired" | "replaced" }. "ended" (the host closed the link) is the "closed" status.
export const readClosedEvent = event => ({ reason: event?.reason === "expired" ? "expired" : event?.reason === "replaced" ? "replaced" : "closed" });

// Per-tab resume token: lets a reconnecting tab take its own seat back (CALL-ROOMS.md). Changes on every join.
const resumeKey = callId => "videomeet:room-resume:" + callId;
export const loadResume = callId => { try { return window.sessionStorage.getItem(resumeKey(callId)) || undefined; } catch { return undefined; } };
export const saveResume = (callId, token) => { try { if (typeof token === "string" && token) window.sessionStorage.setItem(resumeKey(callId), token); } catch { /* storage unavailable: a rejoin may report busy */ } };

// Payload for the guest's offer. In room mode the server picks the recipient, so no target is sent.
export const roomCallFields = callId => ({ room: callId });

export const formatUntil = expiresAt => Number.isSafeInteger(expiresAt)
  ? new Date(expiresAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";

// The one place the waiting / arrival / ended copy lives.
// `afterCall`: a call already ended while the other person stayed on the page, so they have not asked again.
export function roomStatusCopy({ status, role, peerName, expiresAt, afterCall = false }) {
  const until = formatUntil(expiresAt);
  switch (status) {
    case "waiting": return role === "guest" ? "Waiting for the host to let you in." : "Waiting for the other person. Share the call link.";
    case "here": if (afterCall) return role === "guest"
      ? (peerName || "The host") + " is still here. Ask to join again when you’re ready."
      : (peerName || "They") + (peerName ? " is" : "’re") + " still here. They can ask to join again.";
      return role === "guest"
      ? "Waiting for " + (peerName || "the host") + " to let you in."
      : peerName ? peerName + " is here and wants to join." : "They’re here and want to join.";
    case "left": return (peerName || "They") + " left. They can rejoin with the same link" + (until ? " until " + until : "") + ".";
    case "unavailable": return "This call link isn’t available. It may have expired or already have two people.";
    case "busy": return "You’re already in this call in another tab.";
    case "replaced": return "You joined this call from another tab, so this one has closed.";
    case "closed": return "This call link was closed.";
    case "expired": return "This call link has expired.";
    default: return "";
  }
}
