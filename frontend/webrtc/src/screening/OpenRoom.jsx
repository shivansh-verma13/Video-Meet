import { useEffect, useId, useRef, useState } from "react";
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

let sampleCitationDemonstrated = false;

function SampleCitation() {
  const [expanded, setExpanded] = useState(false);
  const [showPointer, setShowPointer] = useState(false);
  const [interacted, setInteracted] = useState(false);
  const target = useRef(null);
  const stopDemo = useRef(null);
  const id = useId();

  useEffect(() => {
    if (sampleCitationDemonstrated || interacted || !window.IntersectionObserver || !window.matchMedia) return;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (reducedMotion.matches) return;
    let introTimer, clickTimer, canceled = false;
    function reset() {
      clearTimeout(introTimer);
      clearTimeout(clickTimer);
      introTimer = clickTimer = undefined;
      setShowPointer(false);
    }
    const observer = new window.IntersectionObserver(entries => {
      if (canceled) return;
      if (!entries.some(entry => entry.isIntersecting && entry.intersectionRatio >= .75)) {
        reset();
        return;
      }
      if (introTimer !== undefined || clickTimer !== undefined) return;
      introTimer = window.setTimeout(() => {
        introTimer = undefined;
        if (canceled) return;
        setShowPointer(true);
        clickTimer = window.setTimeout(() => {
          if (canceled) return;
          sampleCitationDemonstrated = true;
          stop();
          setExpanded(true);
        }, 1050);
      }, 600);
    }, { threshold: .75 });
    function dispose() {
      canceled = true;
      reset();
      observer.disconnect();
      window.removeEventListener("pointerdown", stop, true);
      window.removeEventListener("keydown", stop, true);
      reducedMotion.removeEventListener?.("change", stop);
      stopDemo.current = null;
    }
    function stop() {
      dispose();
      setInteracted(true);
    }
    stopDemo.current = stop;
    observer.observe(target.current);
    window.addEventListener("pointerdown", stop, true);
    window.addEventListener("keydown", stop, true);
    reducedMotion.addEventListener?.("change", stop);
    return dispose;
  }, [interacted]);

  return <div className="or-landing-citation">
    <div className="or-landing-source" ref={target}>
      <button type="button" className="or-landing-timestamp" aria-expanded={expanded} aria-controls={id}
        aria-label={`Check the sample transcript at ${recordSource.timestamp}`}
        onFocus={() => stopDemo.current?.()}
        onClick={() => {
          stopDemo.current?.();
          setInteracted(true);
          setExpanded(current => !current);
        }}>{recordSource.timestamp}<span className="or-landing-caret" aria-hidden="true">⌄</span></button>
      <span className="or-landing-label">Check the source</span>
      {showPointer && <svg className="or-landing-demo-pointer" width="24" height="28" viewBox="0 0 24 28" aria-hidden="true" focusable="false"><path d="M4 2v20l5-4 3 7 4-2-3-7h7z" fill="#2539c7" stroke="white" strokeWidth="1.5" strokeLinejoin="round" /></svg>}
    </div>
    <figure id={id} hidden={!expanded}>
      <blockquote>“{recordSource.text}”</blockquote>
      <figcaption>{recordSource.speaker} · Transcript excerpt</figcaption>
    </figure>
  </div>;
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
          <SampleCitation />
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
