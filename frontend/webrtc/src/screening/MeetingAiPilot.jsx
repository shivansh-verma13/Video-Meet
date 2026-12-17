import { useEffect, useRef, useState } from "react";
import MeetingAiNotesRehearsal from "./MeetingAiNotesRehearsal";
import CitedTranscriptAnswer, { parseTranscriptAnswer } from "./CitedTranscriptAnswer";

const actions = [
  ["before", "Find evidence from before the meeting"],
  ["during", "Find evidence from this meeting"],
  ["draft", "Draft a follow-up for review"],
];
const hostActions = [["start", "Start fictional meeting"], ["advanceFixture", "Reveal next fixture segment"], ["end", "End fictional meeting"]];
const messages = {
  consent: "Consent choice recorded. Both participants must opt in before the fixture starts.",
  start: "The fictional meeting has started.",
  advanceFixture: "The next fictional segment is available.",
  end: "The fictional meeting has ended.",
};
const citations = ({ meetingId, segmentId, revision }) =>
  [meetingId, segmentId, revision === undefined ? null : "revision " + revision].filter(Boolean).join(" · ");

const readableProposal = proposal => typeof proposal?.proposalId === "string" &&
  typeof proposal.title === "string" && typeof proposal.body === "string";

function ProposalText({ proposal }) {
  return <>
    <h3>{proposal.title}</h3><p>{proposal.body}</p>
    {Array.isArray(proposal.sources) && <ul aria-label="Follow-up evidence">{proposal.sources.filter(source =>
      typeof source?.meetingId === "string" && typeof source.segmentId === "string").map((source, index) =>
      <li key={index}>{citations({ ...source, revision: source.revision ?? proposal.revision })}</li>)}</ul>}
  </>;
}

export default function MeetingAiPilot({ api, userId }) {
  const [role, setRole] = useState(null);
  const [lexical, setLexical] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [notesRehearsal, setNotesRehearsal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [answer, setAnswer] = useState(null);
  const [hits, setHits] = useState([]);
  const [proposal, setProposal] = useState(null);
  const [approvedPreview, setApprovedPreview] = useState(null);
  const [message, setMessage] = useState("");
  const actionController = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    api.status(controller.signal).then(
      ({ enabled, role, notesRehearsal, reason, evidenceMode }) => {
        if (!controller.signal.aborted && role && !enabled && reason) setBlocked(true);
        if (!controller.signal.aborted && enabled) {
          setRole(role);
          setLexical(evidenceMode === "lexical-fixture");
          setNotesRehearsal(role === "host" && notesRehearsal === true);
        }
      },
      () => { /* No role, no AI controls. */ },
    );
    return () => {
      controller.abort();
      actionController.current?.abort();
    };
  }, [api, userId]);

  if (!role) return blocked ? <section className="or-followups" aria-labelledby="meeting-ai-readiness">
    <h2 id="meeting-ai-readiness">Fictional Meeting AI review</h2>
    <p role="status">The read-only search connection isn’t ready. Questions and drafts are unavailable.</p>
  </section> : null;

  async function run(action, args) {
    if (actionController.current) return;
    const controller = new AbortController();
    actionController.current = controller;
    setBusy(true);
    setMessage("");
    setHits([]);
    setAnswer(null);
    setApprovedPreview(null);
    if (action !== "approve" && action !== "reject" && action !== "draft") setProposal(null);
    try {
      const result = await api.run(action, args, controller.signal);
      if (controller.signal.aborted) return;
      if (action === "before" || action === "during") {
        const sourceHits = Array.isArray(result) ? result.filter(item => typeof item?.excerpt === "string" &&
          typeof item?.source?.meetingId === "string" && typeof item.source.segmentId === "string") : [];
        setHits(sourceHits);
        setMessage(sourceHits.length ? "Fictional evidence found." : "No supporting fictional evidence found.");
      } else if (action === "answer") {
        const parsed = parseTranscriptAnswer(result);
        setAnswer(parsed?.status === "cited_excerpts" ? parsed : null);
        setMessage(!parsed ? "The transcript answer couldn’t be verified. Try again." :
          parsed.status === "cited_excerpts" ? "Cited excerpts found." :
          parsed.reason === "action_requires_separate_approval" ? "Ask is read-only. Use the separate follow-up review to propose an action." :
          "No supporting excerpts in the revealed fictional transcript.");
      } else if (action === "draft") {
        const next = result?.status === "proposed" && result.saved === false ? result.proposal : null;
        setProposal(readableProposal(next) ? next : null);
        setMessage(readableProposal(next) ? "Review this draft before approving it." : "No new follow-up was supported by the evidence.");
      } else if (action === "approve") {
        const validated = result?.status === "approved_for_preview" && result.saved === false &&
          readableProposal(result.proposal) && result.proposal.proposalId === args.proposalId;
        if (validated) {
          setProposal(null);
          setApprovedPreview(result.proposal);
        }
        setMessage(validated ? "Approved for preview only. Nothing was saved." :
          "Approval wasn’t confirmed. Try again.");
      } else if (action === "reject") {
        if (result?.status === "rejected" && result.saved === false) {
          setProposal(null);
          setMessage("Draft rejected. Nothing was saved or sent.");
        } else {
          setMessage("Rejection wasn’t confirmed. Try again.");
        }
      } else {
        setMessage(action === "consent" && args.decision === false ?
          "Consent revoked. Fictional evidence and drafts cleared from this view." : messages[action]);
      }
    } catch {
      if (!controller.signal.aborted) {
        if (action !== "reject") setProposal(null);
        setMessage(action === "reject" ? "Rejection wasn’t confirmed. Try again." :
          "This action is not available. Check consent and meeting state, then try again.");
      }
    } finally {
      actionController.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return <section className="or-followups" aria-labelledby="meeting-ai-title">
    <h2 id="meeting-ai-title">Meeting AI pilot</h2>
    <p>Fictional transcript only. This doesn’t record or transcribe calls, or save anything to Notes.</p>
    {lexical && <p>Keyword search rehearsal. Atlas vector search is not connected in this mode.</p>}
    <fieldset disabled={busy}>
      <legend>Transcript fixture consent</legend>
      <button type="button" onClick={() => run("consent", { decision: true })}>Allow fictional transcript</button>{" "}
      <button type="button" onClick={() => run("consent", { decision: false })}>Revoke consent</button>
    </fieldset>
    <fieldset disabled={busy}>
      <legend>Search and follow-up</legend>
      <label htmlFor="meeting-ai-query">Question about the fictional meeting</label>{" "}
      <input aria-describedby="meeting-ai-ask-hint" id="meeting-ai-query" value={query} maxLength={500} onChange={event => setQuery(event.target.value)} />
      <button type="button" disabled={!query.trim() || query.trim().length > 250} onClick={() => run("answer", { query })}>Ask transcript</button>
      {actions.filter(([id]) => role === "host" || id === "during").map(([id, label]) =>
        <button key={id} type="button" onClick={() => run(id, { query })}>{label}</button>)}
      {role === "host" && hostActions.map(([id, label]) =>
        <button key={id} type="button" onClick={() => run(id)}>{label}</button>)}
      <p id="meeting-ai-ask-hint">Ask the revealed transcript during the fictional meeting (up to 250 characters).</p>
    </fieldset>
    <p role="status">{busy ? "Working with fictional data…" : message}</p>
    <CitedTranscriptAnswer answer={answer} />
    {hits.length > 0 && <ul aria-label="Fictional evidence">{hits.map(({ excerpt, source }, index) =>
      <li key={index}><blockquote>{excerpt}</blockquote><small>{citations(source)}</small></li>)}</ul>}
    {proposal && <article aria-label="Follow-up draft">
      <ProposalText proposal={proposal} />
      <button type="button" disabled={busy} onClick={() => run("approve", { proposalId: proposal.proposalId, approved: true })}>
        Approve preview only
      </button>{" "}
      <button type="button" disabled={busy} onClick={() => run("reject", { proposalId: proposal.proposalId })}>
        Reject draft
      </button>
    </article>}
    {approvedPreview && <article aria-label="Approved follow-up preview">
      <ProposalText proposal={approvedPreview} />
      <p>Preview only. No messages or Notes were created.</p>
      {notesRehearsal && <MeetingAiNotesRehearsal key={approvedPreview.proposalId}
        api={api} proposalId={approvedPreview.proposalId} />}
    </article>}
  </section>;
}
