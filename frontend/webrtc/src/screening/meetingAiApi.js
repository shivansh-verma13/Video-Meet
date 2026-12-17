const privateStage = "https://videomeet-ai-staging.onrender.com";
const pilotHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);
const roles = new Set(["host", "guest"]);
const actions = new Set(["consent", "before", "during", "answer", "draft", "start", "advanceFixture", "end", "approve", "reject", "notes-export"]);

export function permitsLocalMeetingAi(origin, config) {
  if (config?.mode !== "product" || config.meetingAI?.enabled !== true ||
      config.meetingAI.mode !== "fictional") return false;
  try {
    const url = new URL(origin);
    if (config.meetingAI.deployment === "private-staging") return origin === privateStage;
    if (config.meetingAI.deployment != null) return false;
    return url.origin === origin && ["http:", "https:"].includes(url.protocol) && pilotHosts.has(url.hostname);
  } catch { return false; }
}

export function createMeetingAiApi({ origin, config, fetchImpl } = {}) {
  if (!permitsLocalMeetingAi(origin, config) || typeof fetchImpl !== "function") return undefined;

  const lexical = origin === privateStage && config.meetingAI.evidenceMode === "lexical-fixture";

  async function request(path, body, signal) {
    const result = await fetchImpl("/auth/meeting-ai/" + path, {
      method: body === undefined ? "GET" : "POST",
      credentials: "same-origin", cache: "no-store", redirect: "error", signal,
      headers: body === undefined ? { Accept: "application/json" } :
        { Accept: "application/json", "Content-Type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (signal?.aborted || !result.ok ||
        !/^application\/json(?:\s*;|$)/i.test(result.headers.get("content-type") ?? "")) {
      throw new Error("Meeting AI is unavailable");
    }
    return result.json();
  }

  return {
    async status(signal) {
      const status = await request("status", undefined, signal);
      if (typeof status?.enabled !== "boolean" || status.mode !== "fictional" ||
          (status.role !== null && !roles.has(status.role)) ||
          (status.enabled && (lexical ? status.evidenceMode !== "lexical-fixture" : status.evidenceMode != null))) throw new Error("Meeting AI is unavailable");
      return { enabled: status.enabled, mode: status.mode, role: status.role, ...(origin === privateStage && ["atlas_not_configured", "atlas_unavailable"].includes(status.reason) ? { reason: status.reason } : {}),
        ...(status.enabled && lexical ? { evidenceMode: "lexical-fixture" } : {}),
        ...(!lexical && status.enabled && status.role === "host" && status.notesRehearsal === true && { notesRehearsal: true }) };
    },
    async run(action, args = {}, signal) {
      if (!actions.has(action) || (lexical && action === "notes-export")) throw new Error("Unsupported meeting AI action");
      let body = {};
      if (action === "before" || action === "during" || action === "answer" || action === "draft") {
        const query = typeof args.query === "string" ? args.query.trim() : "";
        if (action === "answer" && !query) throw new Error("Question required");
        if (query.length > (action === "answer" ? 250 : 500)) throw new Error("Query too long");
        body = { query };
      } else if (action === "consent") {
        if (typeof args.decision !== "boolean") throw new Error("Consent decision required");
        body = { decision: args.decision };
      } else if (action === "notes-export") {
        if (typeof args.proposalId !== "string" || !/^[A-Za-z0-9_-]{8,80}$/.test(args.proposalId)) {
          throw new Error("Approved fictional proposal required");
        }
        body = { proposalId: args.proposalId, confirmation: "copy-fictional-follow-up" };
      } else if (action === "approve" || action === "reject") {
        if (typeof args.proposalId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(args.proposalId) ||
            (action === "approve" && args.approved !== true)) throw new Error("Proposal decision required");
        body = { proposalId: args.proposalId, ...(action === "approve" && { approved: true }) };
      }
      // IDs, owner, transcript text and access tokens are not part of the client request.
      const envelope = await request(action, body, signal);
      if (!envelope || typeof envelope !== "object" || !Object.hasOwn(envelope, "result") ||
          (lexical ? envelope.evidenceMode !== "lexical-fixture" : envelope.evidenceMode != null)) {
        throw new Error("Meeting AI is unavailable");
      }
      return envelope.result;
    },
  };
}
