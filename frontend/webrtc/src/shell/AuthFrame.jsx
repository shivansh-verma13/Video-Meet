import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { useTheme } from "../design/theme.jsx";
import { base } from "../screening/fixtures.js";
import "../design/tokens.css";
import "../design/aurora.css";
import "./shell.css";
import { Brand, Icon } from "./Icon.jsx";
import { PageLoader } from "../screening/LoadingStatus.jsx";
import ThemeToggle from "./ThemeToggle.jsx";

export const homePath = base + "/home";

export function AuthFrame({ children }) {
  const { resolved } = useTheme();
  const root = useRef(null);
  useEffect(() => { root.current?.querySelector("h1")?.focus({ preventScroll: true }); }, []);
  return <div className="ad-root ad-auth-frame" data-theme={resolved} ref={root}>
    <header className="ad-bar">
      <Link className="ad-brand" to={base} aria-label="VideoMeet, back to start"><Brand /></Link>
      <div className="ad-bar-right">
        <ThemeToggle iconsOnly />
        <Link className="ad-btn ad-btn--ghost ad-btn--sm" to={base + "/room"}>Sample meeting</Link>
      </div>
    </header>
    <main className="ad-auth" id="ad-main" tabIndex={-1}>
      <div className="ad-auth-card ad-glass">{children}</div>
      <div className="ad-why">
        <h2>After you sign in, you land on your day.</h2>
        <ul>
          <li><Icon name="cal" /><span>Today’s meetings and follow-ups, in one place.</span></li>
          <li><Icon name="video" /><span>One button to start a call, one field to join with a call ID.</span></li>
          <li><Icon name="lock" /><span>Recaps are drafts. Nothing is shared until you approve it.</span></li>
        </ul>
      </div>
    </main>
  </div>;
}

// Where a signed-in person goes from a sign-in or sign-up page: back to where they were headed, or Home.
// Signed-in people never see these forms again, so the old "already signed in" account view is gone from here.
export function signedInTarget(state) {
  const from = typeof state?.from === "string" && state.from.startsWith(base + "/") ? state.from : null;
  return state?.fromNotesExport ? base + "/notes" : from ?? homePath;
}

export function AppLoading({ theme }) {
  return <div className="ad-root" data-theme={theme}>
    <PageLoader slowNote="The account service may be waking up. This can take up to a minute.">Checking your VideoMeet session…</PageLoader>
  </div>;
}
