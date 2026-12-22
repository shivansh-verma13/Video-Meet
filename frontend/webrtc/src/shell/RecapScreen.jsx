import { useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { base, decisions, recordSource, sampleMeeting } from "../screening/fixtures.js";
import "./recap.css";
import { Icon } from "./Icon.jsx";

// Phrases of the draft that can be traced to a line of the transcript. They are matched against the
// current text, so a highlight disappears as soon as the person edits its words away.
const evidencePhrases = ["put the audio-guide qr code by the entrance", "confirm the print deadline"];

function splitDraft(text) {
  const pattern = new RegExp("(" + evidencePhrases.map(p => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")", "gi");
  return text.split(pattern).map((part, index) => ({ part, index, phrase: evidencePhrases.find(p => p === part.toLowerCase()) }));
}

function Quote({ phrase }) {
  const text = recordSource.text;
  const at = phrase ? text.toLowerCase().indexOf(phrase) : -1;
  if (at < 0) return <>“{text}”</>;
  return <>“{text.slice(0, at)}<mark>{text.slice(at, at + phrase.length)}</mark>{text.slice(at + phrase.length)}”</>;
}

export default function RecapScreen({ draft, edit, approve, approval, selected, toggle, exportUnavailable }) {
  const { state } = useLocation();
  const [editing, setEditing] = useState(false);
  const [active, setActive] = useState(null);
  const pieces = useMemo(() => splitDraft(draft), [draft]);
  const traced = pieces.some(piece => piece.phrase);
  const followUps = decisions.filter(item => selected.includes(item.id)).length;
  return <>
    <header className="ad-recap-head">
      <h1 tabIndex={-1}>The meeting record.</h1>
      <p className="ad-lead">{sampleMeeting.title}. Review what was decided and approve the follow-ups.</p>
    </header>
    <p className="ad-ai-note"><Icon name="shield" /><span><strong>Sample AI draft.</strong> Written by AI, so it can be wrong. You review it, and nothing is shared until you approve it.</span></p>
    <div className="ad-recap">
      <article className="ad-recap-main" aria-label="Recap draft">
        <section className="ad-recap-sec" aria-labelledby="ad-recap-sum">
          <div className="ad-recap-sec-head">
            <h2 id="ad-recap-sum">Decisions and next steps</h2>
            <button type="button" className="ad-btn ad-btn--ghost ad-btn--sm" aria-expanded={editing} onClick={() => setEditing(!editing)}><Icon name="edit" />{editing ? "Done editing" : "Edit text"}</button>
          </div>
          {!editing && <p className="ad-recap-text">
            {pieces.map(({ part, index, phrase }) => phrase
              // A span with a button role (not a <button>) so a long phrase can wrap across lines like normal text.
              ? <span key={index} role="button" tabIndex={0} className="ad-hl" aria-pressed={active === phrase} aria-label={`${part}. Show where this was said, ${recordSource.timestamp}`}
                onClick={() => setActive(active === phrase ? null : phrase)}
                onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setActive(active === phrase ? null : phrase); } }}>{part}</span>
              : <span key={index}>{part}</span>)}
          </p>}
          <div hidden={!editing} className="ad-recap-edit">
            <label className="ad-label" htmlFor="sr-recap">Decision</label>
            <textarea id="sr-recap" className="ad-field" rows={4} value={draft} onChange={e => edit(e.target.value)} />
          </div>
          <p className="ad-small">{traced ? "Highlighted phrases link to the moment they were said." : "Edited text no longer links to the transcript."}</p>
        </section>

        <section className="ad-recap-sec" aria-labelledby="ad-recap-fu">
          <h2 id="ad-recap-fu">Follow-up tasks</h2>
          <ul className="ad-checks">
            {decisions.map(item => <li key={item.id}>
              <label className="ad-check"><input type="checkbox" checked={selected.includes(item.id)} onChange={() => toggle(item.id)} />{item.text}</label>
              <span className="ad-small">Owner: {item.owner}</span>
            </li>)}
          </ul>
          <p className="ad-small">{followUps} of {decisions.length} selected. Untick anything that shouldn’t go with the recap.</p>
        </section>
      </article>

      <aside className="ad-recap-side" aria-label="Transcript evidence">
        <section className="ad-glass ad-evidence" data-open={state?.showSampleSource === true || active ? "yes" : undefined}>
          <h2>Where this was said</h2>
          <p className="ad-small"><span className="ad-mono">{recordSource.timestamp}</span> · {recordSource.speaker} · sample transcript</p>
          <blockquote><Quote phrase={active} /></blockquote>
          <p className="ad-small">{sampleMeeting.openItem} Keep it as a follow-up until Inez hears back.</p>
        </section>

        <section className="ad-glass ad-who" aria-labelledby="ad-who-t">
          <h2 id="ad-who-t">Who can see this</h2>
          <ul>
            <li><Icon name="user" /><span><strong>You</strong> can see and edit this draft.</span></li>
            <li><Icon name="doc" /><span><strong>Notes</strong> gets a copy only after you approve it here and confirm in the Notes window.</span></li>
            <li><Icon name="lock" /><span><strong>Everyone else</strong> sees nothing. The other person on the call does not get this recap.</span></li>
          </ul>
        </section>
      </aside>
    </div>

    <div className="ad-recap-bar">
      <div className="ad-recap-actions">
        <button type="button" className="ad-btn ad-btn--pri ad-btn--lg" onClick={approve} disabled={!draft.trim() || Boolean(approval)}><Icon name="shield" />{approval ? "Recap approved" : "Approve recap"}</button>
        {exportUnavailable ? <button type="button" className="ad-btn ad-btn--lg" disabled>Notes export unavailable</button>
          : approval ? <Link className="ad-btn ad-btn--lg" to={base + "/notes"}>Save to Notes</Link>
            : <button type="button" className="ad-btn ad-btn--lg" disabled>Save to Notes</button>}
      </div>
      <p role="status" className="ad-small">{approval ? "Approved. Editing the draft or tasks will require approval again." : "Approve the recap and tasks before saving."}</p>
    </div>
  </>;
}
