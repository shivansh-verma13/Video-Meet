import { LoadingMark } from "./LoadingStatus.jsx";
import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { base, decisions, recordSource, sampleMeeting } from "./fixtures.js";

function SampleRecap() {
  const [recapVisible, setRecapVisible] = useState(false);
  const [transcriptVisible, setTranscriptVisible] = useState(false);
  const recapId = useId();
  const transcriptId = useId();

  function toggleRecap() {
    if (recapVisible) setTranscriptVisible(false);
    setRecapVisible(!recapVisible);
  }

  return <>
    <button type="button" className="ad-btn ad-btn--sm" aria-expanded={recapVisible}
      aria-controls={recapId} onClick={toggleRecap}>{recapVisible ? "Hide sample recap" : "Show sample recap"}</button>
    <div className="ad-proof-recap" id={recapId} hidden={!recapVisible}>
      <dl>
        <div><dt>Decided</dt><dd>{sampleMeeting.decision}</dd></div>
        <div><dt>Still open</dt><dd>{sampleMeeting.openItem}</dd></div>
        <div><dt>Suggested next step · Not approved</dt><dd>{decisions[1].text}.</dd></div>
      </dl>
      <div>
        <button type="button" className="ad-btn ad-btn--sm" aria-expanded={transcriptVisible}
          aria-controls={transcriptId} onClick={() => setTranscriptVisible(current => !current)}>
          {transcriptVisible ? "Hide" : "Show"} transcript · {recordSource.timestamp}
        </button>
        <figure id={transcriptId} hidden={!transcriptVisible}>
          <blockquote>“{recordSource.text}”</blockquote>
          <figcaption>{recordSource.speaker} · Transcript excerpt</figcaption>
        </figure>
      </div>
    </div>
  </>;
}

export function OpenRoomLanding({ portfolio, accountWorkspace, authenticated, signupEnabled, liveAvailable, accountsStatus, onRetryAccounts }) {
  const accountPath = authenticated ? "/home" : signupEnabled ? "/sign-up" : "/sign-in";
  const accountLabel = authenticated ? "Open my workspace" : signupEnabled ? "Create a VideoMeet account" : "Go to sign-in";
  const hasLiveEntry = Boolean(liveAvailable || portfolio?.liveUrl);
  const flow = [
    ["Meet", hasLiveEntry ? "Start or join a real video call." : "Explore the room and its call controls."],
    ["Follow along", "In the sample, see how captions work when everyone agrees."],
    ["Check the recap", "See how a decision or follow-up links to what was said."],
    ["Keep what matters", "Preview keeping the recap here or approving a save to Notes."],
  ];
  return <>
    <section className="ad-hero" aria-labelledby="open-room-title">
      <div className="ad-hero-copy">
        <h1 id="open-room-title" tabIndex={-1}>A meeting you can actually use afterward.</h1>
        <p className="ad-hero-sub">{hasLiveEntry
          ? "Start with a video call. In the sample meeting, see how captions and a recap can help you check what was said."
          : "Explore a sample video call and see how captions and a recap can help you check what was said."}</p>
        <div className="ad-actions">
          {hasLiveEntry && <Link className="ad-btn ad-btn--pri ad-btn--lg" to={base + "/live"}>{portfolio ? "Live call access" : "Start a room"}</Link>}
          <Link className={"ad-btn ad-btn--lg" + (hasLiveEntry ? "" : " ad-btn--pri")} to={base + "/room"}>Explore the sample</Link>
        </div>
        <p className="ad-hero-note">No account needed for the sample.</p>
        {accountsStatus === "connecting" && <p className="ad-hero-note ad-hero-wait" role="status"><LoadingMark />Connecting to VideoMeet accounts… Calling options will appear here.</p>}
        {accountsStatus === "unavailable" && <>
          <p className="ad-hero-note" role="status">We couldn’t reach VideoMeet accounts, so calling options aren’t showing yet.</p>
          <div className="ad-actions"><button type="button" className="ad-btn ad-btn--sm" onClick={onRetryAccounts}>Try again</button></div>
        </>}
        {!hasLiveEntry && !accountsStatus && <p className="ad-hero-note">Live calling isn’t available in this release.</p>}
        {accountWorkspace && <p>{authenticated ? "Back to your account?" : "Want your own workspace?"} <Link to={base + accountPath}>{accountLabel}</Link></p>}
        {portfolio?.signInUrl && <p>Looking for your account? <a href={portfolio.signInUrl} rel="noreferrer">Continue to VideoMeet accounts</a></p>}
      </div>
      <div className="ad-hero-proof">
        <article className="ad-glass ad-proof" aria-labelledby="open-room-record">
          <span className="ad-pill ad-pill--warn">Sample meeting</span>
          <p className="ad-small">{sampleMeeting.title}</p>
          <h2 id="open-room-record">What did we decide?</h2>
          <p className="ad-muted">A short recap of the gallery opening plan, with the original words behind it.</p>
          <SampleRecap />
        </article>
      </div>
    </section>
    <section className="ad-glass ad-flow" aria-labelledby="open-room-flow">
      <h2 id="open-room-flow">From live call to a record you can use.</h2>
      <ol>{flow.map(([label, description], i) => <li key={label}>
        <span className="ad-mono" aria-hidden="true">0{i + 1}</span>
        <h3>{label}</h3><p>{description}</p>
      </li>)}</ol>
    </section>
  </>;
}
