// Adapter for the draft-recap API (plan: backend-plan.md section C; server docs:
// VideoMeetBackend/public-auth/meeting-ai/RECAP-API.md). Paths, field names and status codes live here only.
// Every call rejects with an Error whose `code` is one of: not_found, conflict, rejected, failed.

const PATHS = { list: "/meeting-ai/recaps", read: "/meeting-ai/recap", edit: "/meeting-ai/recap-edit", approve: "/meeting-ai/recap-approve" };

const text = value => typeof value === "string" ? value : "";

// One saved meeting from GET /meeting-ai/recaps. Entries without the fields a row needs are dropped.
function readMeeting(data) {
  if (typeof data?.roomId !== "string" || typeof data.epoch !== "string" || !Number.isSafeInteger(data.callAt)) return null;
  return {
    roomId: data.roomId, epoch: data.epoch, callAt: data.callAt,
    lineCount: Number.isSafeInteger(data.lineCount) ? data.lineCount : 0,
    state: data.state === "approved" ? "approved" : "draft",
    followUps: Array.isArray(data.followUps) ? data.followUps.filter(x => typeof x?.id === "string" && text(x.text)).map(x => ({ id: x.id, text: x.text })) : [],
  };
}

// Turns the server view into the shape the screen uses. Unknown or malformed parts are dropped, not guessed.
export function readRecapView(data) {
  if (!data || typeof data !== "object" || typeof data.roomId !== "string" || !Number.isSafeInteger(data.version)) return null;
  const sources = Array.isArray(data.sources) ? data.sources.filter(x => typeof x?.segmentId === "string").map(x => ({
    segmentId: x.segmentId, text: text(x.text), speaker: x.speaker === "you" ? "you" : "other",
    time: text(x.time ?? x.timestamp ?? x.at),
  })) : [];
  const items = Array.isArray(data.items) ? data.items.filter(x => typeof x?.id === "string").map(x => ({
    id: x.id, text: text(x.text), selected: x.selected !== false,
    sourceSegmentIds: Array.isArray(x.sourceSegmentIds) ? x.sourceSegmentIds.filter(id => typeof id === "string") : [],
  })) : [];
  return {
    roomId: data.roomId, epoch: text(data.epoch), revision: data.revision ?? null, version: data.version,
    state: data.state === "approved" ? "approved" : "draft",
    summary: text(data.summary), items, sources,
    generator: text(data.generator), expiresAt: Number.isSafeInteger(data.expiresAt) ? data.expiresAt : null,
    callAt: Number.isSafeInteger(data.callAt) && data.callAt > 0 ? data.callAt : null,
    approvedAt: Number.isSafeInteger(data.approvedAt) ? data.approvedAt : null,
  };
}

export function createRecapClient(fetcher = (...args) => window.fetch(...args)) {
  async function send(path, signal, body) {
    let res;
    try {
      res = await fetcher(path, { signal, cache: "no-store", credentials: "same-origin", redirect: "error",
        ...(body && { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) }) });
    } catch (cause) {
      if (signal?.aborted) throw cause;
      throw Object.assign(new Error("Recap is unavailable."), { code: "failed" });
    }
    if (!res.ok) throw Object.assign(new Error("Recap request failed."), { code: res.status === 404 ? "not_found" : res.status === 409 ? "conflict" : res.status === 400 ? "rejected" : "failed" });
    return res.json().catch(() => null);
  }
  const unexpected = () => Object.assign(new Error("Unexpected recap response."), { code: "failed" });
  async function call(path, signal, body) {
    const view = readRecapView(await send(path, signal, body));
    if (!view) throw unexpected();
    return view;
  }
  const key = view => ({ roomId: view.roomId, epoch: view.epoch, version: view.version });
  return {
    list: async signal => {
      const data = await send(PATHS.list, signal);
      if (!Array.isArray(data?.meetings)) throw unexpected();
      return data.meetings.map(readMeeting).filter(Boolean);
    },
    read: (roomId, epoch, signal) => call(PATHS.read + "?" + new URLSearchParams({ roomId, epoch }), signal),
    edit: (view, { summary, items }, signal) => call(PATHS.edit, signal, { ...key(view), summary, items: items.map(({ id, text: t, selected }) => ({ id, text: t, selected })) }),
    approve: (view, signal) => call(PATHS.approve, signal, key(view)),
  };
}
