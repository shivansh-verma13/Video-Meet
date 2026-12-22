import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { base } from "../screening/fixtures.js";
import { PublicMeetingHistory } from "../screening/PublicMeetingHistory.jsx";
import MeetingRow, { EmptyState, RowList } from "./MeetingRow.jsx";
import { Icon } from "./Icon.jsx";
import { meetingsFor } from "./sample-data.js";
import { useSavedMeetings } from "./useSavedMeetings.js";
import { InlineLoading } from "../screening/LoadingStatus.jsx";
import { createCallMessage, parseCallId } from "../live/call-rooms-client.js";

function greeting(date) {
  const hour = date.getHours();
  return hour < 5 ? "Good evening" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}
const rows = items => items.map(item => <MeetingRow key={item.id} {...item} />);
const SampleNote = () => <p className="ad-small ad-sample">Sample data. These meetings and follow-ups are fictional.</p>;

const callTime = ms => new Date(ms).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
const recapPath = meeting => base + "/recap/" + encodeURIComponent(meeting.roomId) + "?epoch=" + encodeURIComponent(meeting.epoch);

// Sample accounts keep the fictional lists. Real accounts show only what the server saved for them.
function listsFor(preview, saved) {
  if (preview || saved.status === "off") return { ...meetingsFor(preview), real: false };
  return {
    real: true, sample: false,
    meetings: saved.meetings.map(m => ({
      id: m.roomId, title: "Call on " + callTime(m.callAt), meta: m.lineCount + (m.lineCount === 1 ? " kept line" : " kept lines"),
      state: m.state === "approved" ? "approved" : "needs-approval",
      tone: m.state === "approved" ? "ok" : "warn", status: m.state === "approved" ? "Approved" : "Needs approval",
      action: { to: recapPath(m), label: m.state === "approved" ? "Open recap" : "Review recap" },
    })),
    followUps: saved.meetings.flatMap(m => m.followUps.map(item => ({
      id: m.roomId + ":" + item.id, title: item.text, meta: "From your call on " + callTime(m.callAt),
      action: { to: recapPath(m), label: "Open recap" },
    }))),
  };
}
const SavedNote = ({ local }) => <p className="ad-small ad-sample">Only calls where you both kept lines are listed, up to the six most recent. {local ? "This local version removes them after 24 hours or when the server stops." : "They’re removed after 24 hours."}</p>;
// Loading and failure replace the list, so neither is ever reported as "nothing here".
function SavedState({ saved, children }) {
  if (saved.status === "loading") return <InlineLoading>Loading your meetings…</InlineLoading>;
  if (saved.status === "failed") return <div className="ad-glass ad-empty" role="alert"><strong>Couldn’t load your meetings</strong>
    <p><button type="button" className="ad-btn ad-btn--sm" onClick={saved.reload}>Try again</button></p></div>;
  return children;
}

// `createCall` exists only where the deployment serves call links. Without it, calls connect by socket ID on /live.
function StartCall({ liveAvailable, createCall }) {
  const navigate = useNavigate();
  const [callId, setCallId] = useState("");
  const [creating, setCreating] = useState(false);
  const [problem, setProblem] = useState("");
  const inputId = useId();
  const job = useRef(null);
  useEffect(() => () => job.current?.abort(), []);
  // Creates a server-side call link, then opens its lobby. The link is the only thing the other person needs.
  const start = async () => {
    if (job.current || !liveAvailable || !createCall) return;
    const control = new AbortController();
    job.current = control;
    setProblem("");
    setCreating(true);
    try {
      const made = await createCall(control.signal);
      if (control.signal.aborted) return;
      navigate(base + "/live?call=" + made.callId, { state: { role: "host", expiresAt: made.expiresAt } });
    } catch (error) {
      if (!control.signal.aborted) setProblem(createCallMessage(error?.code));
    } finally {
      if (job.current === control) { job.current = null; if (!control.signal.aborted) setCreating(false); }
    }
  };
  const join = event => {
    event.preventDefault();
    const text = callId.trim();
    if (!text || !liveAvailable) return;
    // A pasted link or a bare link ID opens that call; anything else is an old socket call ID.
    const linked = parseCallId(text);
    if (linked && !createCall) setProblem("Call links aren’t available here. Ask them for their call ID.");
    else if (linked) navigate(base + "/live?call=" + linked);
    else navigate(base + "/live", { state: { callId: text } });
  };
  return <section className="ad-glass ad-start" aria-labelledby="ad-start-title">
    <div className="ad-start-top">
      <div>
        <h2 id="ad-start-title">Start a call</h2>
        <p className="ad-muted">{!liveAvailable ? "Live calls aren’t enabled in this release. You can still open the fictional sample meeting."
          : createCall ? "Create a call link, then share it with the one person you want to talk to."
          : "Open a live call, then share your call ID with the one person you want to talk to."}</p>
      </div>
      {liveAvailable && !createCall ? <Link className="ad-btn ad-btn--pri ad-btn--lg" to={base + "/live"}><Icon name="video" />Open a live call</Link>
        : liveAvailable
        ? <button type="button" className="ad-btn ad-btn--pri ad-btn--lg" disabled={creating} onClick={start}><Icon name="video" />{creating ? "Creating call link…" : "Start a call"}</button>
        : <Link className="ad-btn ad-btn--lg" to={base + "/room"}><Icon name="video" />Try the sample meeting</Link>}
    </div>
    {problem && <p className="ad-alert" role="alert">{problem}</p>}
    <form className="ad-join" onSubmit={join}>
      <div className="ad-join-field">
        <label className="ad-label" htmlFor={inputId}>{createCall ? "Have a call link or ID?" : "Have a call ID?"}</label>
        <input id={inputId} className="ad-field ad-mono" value={callId} onChange={e => setCallId(e.target.value)} maxLength={300}
          placeholder={createCall ? "Paste the call link or ID" : "Paste the call ID"} autoComplete="off" spellCheck={false} disabled={!liveAvailable} />
      </div>
      <button type="submit" className="ad-btn" disabled={!liveAvailable || !callId.trim()}>Join call</button>
    </form>
  </section>;
}

export function Home({ username, preview, liveAvailable, createCall, recapClient }) {
  const now = useMemo(() => new Date(), []);
  const saved = useSavedMeetings(preview ? null : recapClient);
  const { meetings, followUps, sample, real } = listsFor(preview, saved);
  const pending = real && saved.status !== "ready";
  const needsYou = [...meetings.filter(m => m.state === "needs-approval"), ...followUps];
  const today = now.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  return <>
    <h1 tabIndex={-1}>{greeting(now)}, {username}.</h1>
    <p className="ad-lead">{needsYou.length
      ? needsYou.length + (needsYou.length === 1 ? " item needs" : " items need") + " your attention."
      : pending ? "Start a call or join one with a call ID." : "Nothing is waiting for you. Start a call or join one with a call ID."}</p>
    <StartCall liveAvailable={liveAvailable} createCall={createCall} />
    <section className="ad-sec" aria-labelledby="ad-today">
      <h2 id="ad-today">{real ? "Recent meetings" : "Today"}<span className="ad-sub">{today}</span></h2>
      <SavedState saved={saved}>{meetings.length ? <RowList label={real ? "Recent meetings" : "Today’s meetings"}>{rows(meetings)}</RowList>
        : <EmptyState title="No meetings yet">{real ? "Calls where you both kept lines will be listed here." : "Calls you make or join will be listed here with the state of their recap."}</EmptyState>}</SavedState>
      {real && <SavedNote local={recapClient.local} />}
    </section>
    {!pending && <section className="ad-sec" aria-labelledby="ad-needs">
      <h2 id="ad-needs">Needs you</h2>
      {needsYou.length ? <RowList label="Needs you">{rows(needsYou)}</RowList>
        : <EmptyState title="All clear">Recaps waiting for your approval and follow-ups will show up here.</EmptyState>}
    </section>}
    {sample && <SampleNote />}
  </>;
}

const filters = [["all", "All"], ["needs-approval", "Needs approval"], ["no-recap", "No recap"]];
const savedFilters = [["all", "All"], ["needs-approval", "Needs approval"], ["approved", "Approved"]];

export function Meetings({ preview, historyClient, recapClient }) {
  const afterCall = useLocation().state?.keptLines === true;
  const saved = useSavedMeetings(preview ? null : recapClient, afterCall);
  const { meetings, sample, real } = listsFor(preview, saved);
  const [filter, setFilter] = useState("all");
  const shown = filter === "all" ? meetings : meetings.filter(m => m.state === filter);
  return <>
    <h1 tabIndex={-1}>Meetings</h1>
    <p className="ad-lead">{real ? "Calls where you both kept lines, with the state of your recap." : "Every call, with the state of its recap."}</p>
    {meetings.length > 0 && <div className="ad-chips" role="group" aria-label="Filter meetings">
      {(real ? savedFilters : filters).map(([value, label]) => <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>)}
    </div>}
    {/* Saved history is its own list, so an empty sample list must not claim there are no meetings above it. */}
    {(real || meetings.length > 0 || !historyClient) && <section className="ad-sec ad-sec--tight" aria-label="Meeting list">
      <SavedState saved={saved}>{shown.length ? <RowList label="Meetings">{rows(shown)}</RowList>
        : <EmptyState title={meetings.length ? "No meetings match this filter" : "No meetings yet"}>{meetings.length ? "Choose another filter to see the rest." : real ? "Calls where you both kept lines will be listed here." : "Calls you make or join will be listed here."}</EmptyState>}</SavedState>
      {real && <SavedNote local={recapClient.local} />}
    </section>}
    {historyClient && <div className="ad-history"><PublicMeetingHistory client={historyClient} waitForSaved={afterCall} onRemoved={saved.reload} /></div>}
    {sample && <SampleNote />}
  </>;
}

export function FollowUps({ preview, recapClient }) {
  const saved = useSavedMeetings(preview ? null : recapClient);
  const { followUps, sample, real } = listsFor(preview, saved);
  return <>
    <h1 tabIndex={-1}>Follow-ups</h1>
    <p className="ad-lead">Tasks from approved recaps. Nothing is added until you approve a recap.</p>
    <section className="ad-sec ad-sec--tight" aria-label="Follow-up list">
      <SavedState saved={saved}>{followUps.length ? <RowList label="Follow-ups">{rows(followUps)}</RowList>
        : <EmptyState title="No follow-ups yet">Approve a recap and its follow-ups will be collected here.</EmptyState>}</SavedState>
      {real && <SavedNote local={recapClient.local} />}
    </section>
    {sample && <SampleNote />}
  </>;
}
