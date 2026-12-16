import { Link } from "react-router-dom";
import { base } from "./fixtures.js";
import door from "./open-room-assets/door.svg";
import wire from "./open-room-assets/wire.svg";
import "./open-room.css";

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
  return <>
    <section className="or-hero-head" aria-labelledby="open-room-title">
      <h1 id="open-room-title" tabIndex={-1}>Meet on video.{" "}<span>See how it works.</span></h1>
      <p>{hasLiveEntry
        ? "Join a live call, or explore a fictional meeting at your own pace."
        : "Try a fictional meeting and see what a recap can look like. Live calling isn’t available in this release."}</p>
    </section>
    <section className="or-entry" aria-labelledby="open-room-entry">
      <div className="or-entry-copy">
        <p className="or-label">VideoMeet</p>
        <h2 id="open-room-entry">{hasLiveEntry ? "Join a meeting" : "Explore a meeting"}</h2>
        <p>See the meeting brief, check the sample controls, and review the recap. No account needed.</p>
        <div className="or-actions">
          {hasLiveEntry && <Link className="sr-button" to={base + "/live"}>{portfolio ? "Live call access" : "Join a live call"}</Link>}
          <Link className={"sr-button" + (hasLiveEntry ? " sr-secondary" : "")} to={base + "/room"}>Try a sample meeting <span aria-hidden="true">↗</span></Link>
        </div>
        {accountWorkspace && <div className="or-entry-account"><span>{authenticated ? "Back to your account?" : "Want your own workspace?"}</span><Link to={base + accountPath}>{accountLabel}</Link></div>}
        {portfolio?.signInUrl && <div className="or-entry-account"><span>Looking for your account?</span><a href={portfolio.signInUrl} rel="noreferrer">Continue to VideoMeet accounts</a></div>}
      </div>
      <div className="or-door" aria-hidden="true"><img src={door} alt="" width="620" height="400" /></div>
    </section>
  </>;
}

export function RoomPlaque({ label, title, status }) {
  return <div className="or-plaque">
    <img src={wire} alt="" aria-hidden="true" width="270" height="250" />
    <span className="or-label">{label}</span>
    <h2>{title}</h2>
    <p>{status}</p>
  </div>;
}
