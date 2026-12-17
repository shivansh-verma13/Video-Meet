import { Link } from "react-router-dom";
import { base, recordSource, sampleMeeting } from "./fixtures.js";
import wire from "./open-room-assets/wire.svg";
import "./open-room.css";
import "./open-room-landing.css";

export function RoomBrand() {
  return <Link to={base} className="sr-brand or-brand">
    <svg viewBox="0 0 26 27" width="25" height="26" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.1">
      <path d="M3 24V3h17v21M7 24V6l12-3v21M2 24h22M13 14h2" />
    </svg>
    VideoMeet
  </Link>;
}

export function OpenRoomLanding({ portfolio, accountWorkspace, authenticated, signupEnabled, liveAvailable }) {
  const accountPath = authenticated ? "/my-workspace" : signupEnabled ? "/sign-up" : "/sign-in";
  const accountLabel = authenticated ? "Open my workspace" : signupEnabled ? "Create a VideoMeet account" : "Go to sign-in";
  const hasLiveEntry = Boolean(liveAvailable || portfolio?.liveUrl);
  const flow = [
    ["Meet", hasLiveEntry ? "Start or join a real video call." : "Explore the room and its call controls."],
    ["Follow along", "In the sample, see how captions work when everyone agrees."],
    ["Check the recap", "See how a decision or follow-up links to what was said."],
    ["Keep what matters", "Preview keeping the recap here or approving a save to Notes."],
  ];
  return <div className="or-landing">
    <section className="or-landing-hero" aria-labelledby="open-room-title">
      <div className="or-landing-copy">
        <p className="or-landing-label">Video calls with a record you can check</p>
        <h1 id="open-room-title" tabIndex={-1}>A meeting you can actually use <span>afterward.</span></h1>
        <p className="or-landing-intro">{hasLiveEntry
          ? "Start with a video call. In the sample meeting, see how captions and a recap can help you check what was said."
          : "Explore a sample video call and see how captions and a recap can help you check what was said."}</p>
        <div className="or-landing-actions">
          {hasLiveEntry && <Link className="sr-button" to={base + "/live"}>{portfolio ? "Live call access" : "Start a room"} <span aria-hidden="true">↗</span></Link>}
          <Link className={hasLiveEntry ? "or-landing-sample" : "sr-button"} to={base + "/room"}>Explore the sample <span aria-hidden="true">→</span></Link>
        </div>
        <p className="or-landing-note">No account needed for the sample.</p>
        {!hasLiveEntry && <p className="or-landing-note">Live calling isn’t available in this release.</p>}
        {accountWorkspace && <div className="or-entry-account"><span>{authenticated ? "Back to your account?" : "Want your own workspace?"}</span><Link to={base + accountPath}>{accountLabel}</Link></div>}
        {portfolio?.signInUrl && <div className="or-entry-account"><span>Looking for your account?</span><a href={portfolio.signInUrl} rel="noreferrer">Continue to VideoMeet accounts</a></div>}
      </div>
      <div className="or-landing-evidence">
        <div className="or-landing-evidence-title">
          <span className="or-landing-label">Sample meeting</span>
          <span className="or-landing-label">Meeting record</span>
        </div>
        <article className="or-landing-paper" aria-labelledby="open-room-record">
          <p className="or-landing-label">{sampleMeeting.title}</p>
          <h2 id="open-room-record">What did we decide?</h2>
          <p className="or-landing-decision"><strong>{sampleMeeting.decision}</strong></p>
          <p>{sampleMeeting.openItem}</p>
          <figure>
            <div className="or-landing-source"><Link className="or-landing-timestamp" to={base + "/record"} state={{ showSampleSource: true }} aria-label={`Check the sample transcript at ${recordSource.timestamp}`}>{recordSource.timestamp}</Link><span className="or-landing-label">Check the source</span></div>
            <blockquote>“{recordSource.text}”</blockquote>
            <figcaption>{recordSource.speaker} · Transcript excerpt</figcaption>
          </figure>
          <Link className="or-landing-record-link" to={base + "/record"}>Open the sample recap <span aria-hidden="true">↗</span></Link>
        </article>
      </div>
    </section>
    <section className="or-landing-flow" aria-labelledby="open-room-flow">
      <h2 id="open-room-flow">From live call to a record you can use.</h2>
      <ol>{flow.map(([label, description], i) => <li key={label}>
        <span className="or-landing-label" aria-hidden="true">0{i + 1}</span>
        <h3>{label}</h3><p>{description}</p>
      </li>)}</ol>
    </section>
  </div>;
}

export function RoomPlaque({ label, title, status }) {
  return <div className="or-plaque">
    <img src={wire} alt="" aria-hidden="true" width="270" height="250" />
    <span className="or-label">{label}</span>
    <h2>{title}</h2>
    <p>{status}</p>
  </div>;
}
