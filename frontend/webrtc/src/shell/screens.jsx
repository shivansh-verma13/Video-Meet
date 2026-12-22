import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { base } from "../screening/fixtures.js";
import { PublicMeetingHistory } from "../screening/PublicMeetingHistory.jsx";
import MeetingRow, { EmptyState, RowList } from "./MeetingRow.jsx";
import { Icon } from "./Icon.jsx";
import { meetingsFor } from "./sample-data.js";
import { createCallMessage, parseCallId } from "../live/call-rooms-client.js";

function greeting(date) {
  const hour = date.getHours();
  return hour < 5 ? "Good evening" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}
const rows = items => items.map(item => <MeetingRow key={item.id} {...item} />);
const SampleNote = () => <p className="ad-small ad-sample">Sample data. These meetings and follow-ups are fictional.</p>;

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

export function Home({ username, preview, liveAvailable, createCall }) {
  const now = useMemo(() => new Date(), []);
  const { meetings, followUps, sample } = meetingsFor(preview);
  const needsYou = [...meetings.filter(m => m.state === "needs-approval"), ...followUps];
  const today = now.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
  return <>
    <h1 tabIndex={-1}>{greeting(now)}, {username}.</h1>
    <p className="ad-lead">{needsYou.length
      ? needsYou.length + (needsYou.length === 1 ? " item needs" : " items need") + " your attention."
      : "Nothing is waiting for you. Start a call or join one with a call ID."}</p>
    <StartCall liveAvailable={liveAvailable} createCall={createCall} />
    <section className="ad-sec" aria-labelledby="ad-today">
      <h2 id="ad-today">Today<span className="ad-sub">{today}</span></h2>
      {meetings.length ? <RowList label="Today’s meetings">{rows(meetings)}</RowList>
        : <EmptyState title="No meetings yet">Calls you make or join will be listed here with the state of their recap.</EmptyState>}
    </section>
    <section className="ad-sec" aria-labelledby="ad-needs">
      <h2 id="ad-needs">Needs you</h2>
      {needsYou.length ? <RowList label="Needs you">{rows(needsYou)}</RowList>
        : <EmptyState title="All clear">Recaps waiting for your approval and follow-ups will show up here.</EmptyState>}
    </section>
    {sample && <SampleNote />}
  </>;
}

const filters = [["all", "All"], ["needs-approval", "Needs approval"], ["no-recap", "No recap"]];

export function Meetings({ preview, historyClient }) {
  const { meetings, sample } = meetingsFor(preview);
  const afterCall = useLocation().state?.keptLines === true;
  const [filter, setFilter] = useState("all");
  const shown = filter === "all" ? meetings : meetings.filter(m => m.state === filter);
  return <>
    <h1 tabIndex={-1}>Meetings</h1>
    <p className="ad-lead">Every call, with the state of its recap.</p>
    {meetings.length > 0 && <div className="ad-chips" role="group" aria-label="Filter meetings">
      {filters.map(([value, label]) => <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>)}
    </div>}
    {/* Saved history is its own list, so an empty sample list must not claim there are no meetings above it. */}
    {(meetings.length > 0 || !historyClient) && <section className="ad-sec ad-sec--tight" aria-label="Meeting list">
      {shown.length ? <RowList label="Meetings">{rows(shown)}</RowList>
        : <EmptyState title={meetings.length ? "No meetings match this filter" : "No meetings yet"}>{meetings.length ? "Choose another filter to see the rest." : "Calls you make or join will be listed here."}</EmptyState>}
    </section>}
    {historyClient && <div className="ad-history"><PublicMeetingHistory client={historyClient} waitForSaved={afterCall} /></div>}
    {sample && <SampleNote />}
  </>;
}

export function FollowUps({ preview }) {
  const { followUps, sample } = meetingsFor(preview);
  return <>
    <h1 tabIndex={-1}>Follow-ups</h1>
    <p className="ad-lead">Tasks from approved recaps. Nothing is added until you approve a recap.</p>
    <section className="ad-sec ad-sec--tight" aria-label="Follow-up list">
      {followUps.length ? <RowList label="Follow-ups">{rows(followUps)}</RowList>
        : <EmptyState title="No follow-ups yet">Approve a recap and its follow-ups will be collected here.</EmptyState>}
    </section>
    {sample && <SampleNote />}
  </>;
}
