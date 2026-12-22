import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { base } from "../screening/fixtures.js";
import { DocumentSkeleton } from "../screening/LoadingStatus.jsx";
import { Icon } from "./Icon.jsx";
import "./recap.css";

// A private draft built from the lines both people confirmed and chose to keep. It is only a draft: the owner
// edits it, checks the quotes it came from, and approves it explicitly. Props: { client, roomId, epoch }.

// The server sends the call time as a timestamp; the date is shown in the reader's own timezone.
const callDay = ms => new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

const SPEAKERS = { you: "You", other: "Other participant" };

function Quote({ source, phrase }) {
  const at = phrase ? source.text.toLowerCase().indexOf(phrase.trim().toLowerCase()) : -1;
  if (at < 0 || !phrase.trim()) return <>“{source.text}”</>;
  const end = at + phrase.trim().length;
  return <>“{source.text.slice(0, at)}<mark>{source.text.slice(at, end)}</mark>{source.text.slice(end)}”</>;
}

function Notice({ title, children }) {
  return <>
    <header className="ad-recap-head"><h1 tabIndex={-1}>Draft recap</h1></header>
    <section className="ad-glass ad-evidence" role="status"><h2>{title}</h2>{children}
      <p><Link className="ad-btn" to={base + "/meetings"}>Back to meetings</Link></p></section>
  </>;
}

export default function LiveRecapScreen({ client, roomId, epoch }) {
  const [phase, setPhase] = useState("loading");
  const [view, setView] = useState(null);
  const [summary, setSummary] = useState("");
  const [items, setItems] = useState([]);
  const [confirmed, setConfirmed] = useState(false);
  const [activeId, setActiveId] = useState(null);
  const [busy, setBusy] = useState("");
  const [status, setStatus] = useState("");
  const [problem, setProblem] = useState("");
  const job = useRef(null);
  const ids = { summary: useId(), confirm: useId() };

  const adopt = next => {
    setView(next);
    setSummary(next.summary);
    setItems(next.items);
  };

  useEffect(() => {
    const control = new AbortController();
    job.current = control;
    setPhase("loading");
    if (!roomId || !epoch) { setPhase("missing"); return undefined; }
    client.read(roomId, epoch, control.signal).then(next => {
      if (control.signal.aborted) return;
      if (next.expiresAt !== null && next.expiresAt <= Date.now()) { setPhase("expired"); return; }
      adopt(next);
      setConfirmed(false);
      setActiveId(next.items.find(item => item.sourceSegmentIds.length)?.id ?? null);
      setPhase("ready");
    }).catch(error => {
      if (control.signal.aborted) return;
      setPhase(error?.code === "not_found" ? "missing" : "failed");
    });
    return () => control.abort();
  }, [client, roomId, epoch]);

  const dirty = Boolean(view) && (summary !== view.summary || items.length !== view.items.length ||
    items.some((item, i) => item.text !== view.items[i].text || item.selected !== view.items[i].selected));
  const approved = view?.state === "approved" && !dirty;
  const sourceById = useMemo(() => new Map((view?.sources ?? []).map(source => [source.segmentId, source])), [view]);
  const activeItem = items.find(item => item.id === activeId) ?? null;
  const activeSources = activeItem ? activeItem.sourceSegmentIds.map(id => sourceById.get(id)).filter(Boolean) : [];

  // Any change to the text or the ticks withdraws the person's confirmation, and an approved draft is no longer approved.
  const changeSummary = value => { setSummary(value); setConfirmed(false); setStatus(""); };
  const changeItem = (id, patch) => { setItems(list => list.map(item => item.id === id ? { ...item, ...patch } : item)); setConfirmed(false); setStatus(""); };

  async function run(label, work, done) {
    if (busy) return;
    const control = new AbortController();
    job.current = control;
    setBusy(label);
    setProblem("");
    try {
      const next = await work(control.signal);
      if (control.signal.aborted) return;
      adopt(next);
      setConfirmed(false);
      setStatus(done);
    } catch (error) {
      if (control.signal.aborted) return;
      if (error?.code === "conflict") setPhase("conflict");
      else if (error?.code === "not_found") setPhase("missing");
      else setProblem(error?.code === "rejected" ? "That change wasn’t accepted. Check the text and try again." : "Couldn’t reach the recap. Your edits are still here. Try again.");
    } finally {
      setBusy("");
    }
  }
  const save = () => run("save", signal => client.edit(view, { summary, items }, signal), "Draft saved. Review it, then approve.");
  const approve = () => run("approve", signal => client.approve(view, signal), "Approved. Editing the draft will ask for approval again.");

  if (phase === "loading") return <><header className="ad-recap-head"><h1 tabIndex={-1}>Draft recap</h1></header><DocumentSkeleton>Loading your draft…</DocumentSkeleton></>;
  if (phase === "missing") return <Notice title="This recap isn’t available">
    <p>The saved lines may have expired (they’re kept for one day) or been removed by either person. A removed recap can’t be restored.</p></Notice>;
  if (phase === "expired") return <Notice title="This recap has expired"><p>The saved lines it came from are no longer kept, so the draft is gone too.</p></Notice>;
  if (phase === "failed") return <Notice title="Couldn’t load the recap"><p>Check your connection and open it again from your meetings.</p></Notice>;
  if (phase === "conflict") return <Notice title="This draft changed elsewhere">
    <p>It was edited or approved in another tab. Open it again from your meetings to see the latest version. Your unsaved edits here weren’t applied.</p></Notice>;
  if (!view.items.length && !view.sources.length) return <Notice title="Nothing to recap">
    <p>There are no confirmed lines left to build a recap from, so there’s nothing to approve.</p></Notice>;

  const selectedCount = items.filter(item => item.selected).length;
  const canApprove = confirmed && !dirty && !approved && !busy && summary.trim() && selectedCount > 0 && items.every(item => item.text.trim());
  return <>
    <header className="ad-recap-head">
      <h1 tabIndex={-1}>Draft recap</h1>
      <p className="ad-lead">{view.callAt && <>Your call on <time dateTime={new Date(view.callAt).toISOString()}>{callDay(view.callAt)}</time>. </>}Built from the {view.sources.length} confirmed {view.sources.length === 1 ? "line" : "lines"} you both kept. Check it against what was said, change anything that’s off, then approve it.</p>
    </header>
    <p className="ad-ai-note"><Icon name="shield" /><span><strong>Private draft built from confirmed lines.</strong> Only you can see this. It can miss things or pick the wrong lines, so you review it, and nothing is approved until you say so.</span></p>
    <div className="ad-recap">
      <article className="ad-recap-main" aria-label="Recap draft">
        <section className="ad-recap-sec" aria-labelledby={ids.summary}>
          <h2 id={ids.summary}>Summary</h2>
          <label className="ad-label" htmlFor={ids.summary + "-text"}>Summary text</label>
          <textarea id={ids.summary + "-text"} className="ad-field" rows={3} maxLength={2000} value={summary} onChange={e => changeSummary(e.target.value)} />
        </section>

        <section className="ad-recap-sec" aria-label="Points from the call">
          <h2>Points from the call</h2>
          {items.length ? <ul className="ad-checks">
            {items.map((item, index) => {
              const cited = item.sourceSegmentIds.some(id => sourceById.has(id));
              return <li key={item.id}>
                <label className="ad-check"><input type="checkbox" checked={item.selected} onChange={e => changeItem(item.id, { selected: e.target.checked })} aria-label={"Include point " + (index + 1)} />Include</label>
                <label className="ad-label" htmlFor={ids.summary + "-item-" + index}>Point {index + 1}</label>
                <textarea id={ids.summary + "-item-" + index} className="ad-field" rows={2} maxLength={500} value={item.text} onChange={e => changeItem(item.id, { text: e.target.value })} />
                {cited && <button type="button" className="ad-btn ad-btn--ghost ad-btn--sm" aria-pressed={activeId === item.id} onClick={() => setActiveId(activeId === item.id ? null : item.id)}>
                  <Icon name="list" />Where this was said</button>}
              </li>;
            })}
          </ul> : <p className="ad-small">No single point stood out, so there’s only the summary. You can still edit it.</p>}
          <p className="ad-small">{selectedCount} of {items.length} points included. Untick anything that shouldn’t be in the recap.</p>
        </section>
      </article>

      <aside className="ad-recap-side" aria-label="Where it was said">
        <section className="ad-glass ad-evidence" data-open={activeSources.length ? "yes" : undefined}>
          <h2>Where this was said</h2>
          {activeSources.length ? activeSources.map(source => <div key={source.segmentId}>
            <p className="ad-small">{source.time && <><span className="ad-mono">{source.time}</span> · </>}{SPEAKERS[source.speaker]} · confirmed line</p>
            <blockquote><Quote source={source} phrase={activeItem.text} /></blockquote>
          </div>) : <p className="ad-small">Choose “Where this was said” on a point to see the confirmed line it came from.</p>}
          {activeSources.length > 0 && !activeSources.some(source => source.text.toLowerCase().includes(activeItem.text.trim().toLowerCase())) && <p className="ad-small">Your edited wording no longer matches the line.</p>}
        </section>
        <section className="ad-glass ad-who" aria-labelledby={ids.confirm + "-who"}>
          <h2 id={ids.confirm + "-who"}>Who can see this</h2>
          <ul>
            <li><Icon name="user" /><span><strong>You</strong> can see and edit this draft.</span></li>
            <li><Icon name="lock" /><span><strong>The other person</strong> has their own separate draft. They don’t see yours.</span></li>
            <li><Icon name="doc" /><span><strong>Notes</strong> never gets this draft. Saving to Notes sends the confirmed lines, as a separate step.</span></li>
          </ul>
        </section>
      </aside>
    </div>

    <div className="ad-recap-bar">
      <div className="ad-recap-actions">
        <label className="ad-check" htmlFor={ids.confirm}>
          <input id={ids.confirm} type="checkbox" checked={confirmed} disabled={dirty || approved || Boolean(busy)} onChange={e => setConfirmed(e.target.checked)} />
          I’ve read this draft and it’s correct
        </label>
        <button type="button" className="ad-btn ad-btn--lg" disabled={!dirty || Boolean(busy) || !summary.trim() || items.some(item => !item.text.trim())} onClick={save}>{busy === "save" ? "Saving…" : "Save changes"}</button>
        <button type="button" className="ad-btn ad-btn--pri ad-btn--lg" disabled={!canApprove} onClick={approve}><Icon name="shield" />{approved ? "Recap approved" : busy === "approve" ? "Approving…" : "Approve recap"}</button>
      </div>
      <p role="status" className="ad-small">{problem ? "" : status || (dirty ? "You have unsaved changes. Save them, then confirm and approve." : approved ? "Approved." : "Confirm you’ve read it to turn on approval.")}</p>
      {problem && <p className="ad-alert" role="alert">{problem}</p>}
    </div>
  </>;
}
