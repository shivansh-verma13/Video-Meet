// Adapter for a bounded read-only response. Subjects and citations come from
// the server; transcript text is rendered as plain text, never HTML.
const ID = /^[a-zA-Z0-9_-]{1,128}$/;
const isId = value => typeof value === "string" && ID.test(value);
const evidenceId = ref => [ref.type, ref.meetingId, ref.generation, ref.revision, ref.segmentId].join(":");

export function parseTranscriptAnswer(result) {
  if (result?.saved !== false || result.requiresApprovalForActions !== true ||
      !Array.isArray(result.actions) || result.actions.length !== 0) return null;
  if (result.status === "no_answer") return { status: "no_answer", reason: result.reason };
  if (result.status !== "cited_excerpts" || !Array.isArray(result.body) || !Array.isArray(result.evidence) ||
      result.body.length < 1 || result.body.length > 3 || result.evidence.length > 3) return null;
  const refs = new Map();
  for (const row of result.evidence) {
    const ref = row?.ref;
    if (ref?.type !== "meetingSegment" || !isId(ref.meetingId) || !isId(ref.generation) ||
        !isId(ref.segmentId) || !Number.isSafeInteger(ref.revision) || ref.revision < 0 ||
        evidenceId(ref) !== row.evidenceId || refs.has(row.evidenceId)) return null;
    refs.set(row.evidenceId, ref);
  }
  const used = new Set();
  const quotes = [];
  for (const part of result.body) {
    if (part?.kind !== "transcript_quote" || typeof part.text !== "string" ||
        part.text.length > 1000 || !part.text.trim() || part.evidenceIds?.length !== 1 ||
        !Array.isArray(part.evidenceIds)) return null;
    const key = part.evidenceIds[0];
    const ref = refs.get(key);
    if (!ref || used.has(key)) return null;
    used.add(key);
    quotes.push({ key, text: part.text, ref });
  }
  return used.size === refs.size ? { status: "cited_excerpts", quotes } : null;
}

export default function CitedTranscriptAnswer({ answer }) {
  if (answer?.status !== "cited_excerpts") return null;
  return <article aria-label="Cited transcript answer">
    <h3>What the transcript says</h3>
    <p>Exact excerpts from the fictional transcript. Nothing was saved or sent.</p>
    <ol aria-label="Answer excerpts">{answer.quotes.map(({ key, text }) =>
      <li key={key}><blockquote>{text}</blockquote></li>)}</ol>
    <details>
      <summary>Exact sources ({answer.quotes.length})</summary>
      <ol aria-label="Exact transcript sources">{answer.quotes.map(({ key, ref }) =>
        <li key={key}>Meeting {ref.meetingId} · segment {ref.segmentId} · revision {ref.revision}</li>)}</ol>
    </details>
  </article>;
}
