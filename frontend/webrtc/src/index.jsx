import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import App from "./App.jsx";
import { ThemeProvider } from "./design/theme.jsx";
import { PublicFrame } from "./shell/PublicFrame.jsx";
import { PageLoader } from "./screening/LoadingStatus.jsx";
import { BrowserRouter, HashRouter, MemoryRouter, Link, useLocation } from "react-router-dom";
import { publicEntryLink } from "./portfolio.js";
import { loadVideoMeetConfig, NETLIFY_ACCOUNT_ORIGIN } from "./product-config.js";

const offlinePreview = Boolean(document.querySelector('meta[name="screening-offline-preview"]'));
const meta = name => document.querySelector('meta[name="' + name + '"]')?.content;
const publicPortfolio = meta("videomeet-portfolio") === "true";
const portfolio = publicPortfolio ? {
  liveUrl: publicEntryLink(meta("videomeet-public-live")),
  signInUrl: publicEntryLink(meta("videomeet-public-signin")),
} : undefined;
const portfolioBrowserRouting = publicPortfolio && meta("videomeet-portfolio-browser-router") === "true";
const netlifyAuth = portfolioBrowserRouting && meta("videomeet-netlify-auth") === "true" &&
  window.location.origin === NETLIFY_ACCOUNT_ORIGIN;
const Router = publicPortfolio && !portfolioBrowserRouting ? HashRouter : offlinePreview ? MemoryRouter : BrowserRouter;
const initialEntries = offlinePreview ? ["/screening"] : undefined;
// Only public views may render before the same-origin account service responds.
const independentPaths = new Set(["", "/screening", "/screening/room",
  "/screening/workspace", "/screening/call", "/screening/record"]);

function VideoMeetEntry() {
  const [attempt, setAttempt] = useState(0);
  const [authUnavailable, setAuthUnavailable] = useState(false);
  const { pathname } = useLocation();
  const [appProps, setAppProps] = useState(offlinePreview || (publicPortfolio && !netlifyAuth) ? { portfolio } : null);

  useEffect(() => {
    if (offlinePreview || (publicPortfolio && !netlifyAuth)) return undefined;
    let active = true;
    let settled = false;
    // The account service can take a while to wake, so try again before giving up.
    const fail = () => {
      if (!active || settled) return;
      settled = true;
      if (attempt < 2) setAttempt(n => n + 1);
      else setAuthUnavailable(true);
    };
    const controller = new AbortController();
    const deadline = window.setTimeout(() => {
      controller.abort();
      if (netlifyAuth) fail();
      else setAppProps({});
    }, netlifyAuth ? 12000 : 3500);
    loadVideoMeetConfig({
      origin: window.location.origin, fetchImpl: (...args) => window.fetch(...args), signal: controller.signal,
      requireNetlifyAuth: netlifyAuth,
      allowPublicCalling: netlifyAuth && meta("videomeet-netlify-calling")==="true",
    }).then(props => {
      window.clearTimeout(deadline);
      if (active && !controller.signal.aborted) setAppProps(props);
    }, () => {
      window.clearTimeout(deadline);
      fail();
    });
    return () => { active = false; window.clearTimeout(deadline); controller.abort(); };
  }, [attempt]);

  const retry = () => { setAuthUnavailable(false); setAttempt(0); };

  if (!appProps && netlifyAuth && independentPaths.has(pathname.replace(/\/+$/, ""))) {
    return <App productMode accountsStatus={authUnavailable ? "unavailable" : "connecting"} onRetryAccounts={retry} />;
  }
  if (!appProps && authUnavailable) return <ThemeProvider><PublicFrame>
    <section className="ad-glass ad-panel ad-stack">
      <h1>VideoMeet accounts aren’t ready yet</h1>
      <p role="status">The account service may be waking up. Retry or open the sample without signing in.</p>
      <div className="ad-actions">
        <button type="button" className="ad-btn ad-btn--pri" onClick={retry}>Retry connection</button>
        <Link className="ad-btn" to="/screening/room">Open sample</Link>
      </div>
    </section>
  </PublicFrame></ThemeProvider>;
  if (!appProps) {
    const openingAccount = /^\/screening\/(?:sign-in|sign-up|my-workspace|live)\/?$/.test(pathname);
    return <ThemeProvider><PublicFrame>
      <PageLoader heading="h1" title={openingAccount ? "VideoMeet accounts" : "VideoMeet"}
        slowNote={openingAccount ? "The account service may be waking up. This can take up to a minute." : undefined}
        actions={openingAccount && <Link className="ad-btn" to="/screening/room">Open sample</Link>}>
        {openingAccount ? "Connecting to VideoMeet accounts…" : "Opening VideoMeet…"}
      </PageLoader>
    </PublicFrame></ThemeProvider>;
  }
  return <App {...appProps} />;
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <Router initialEntries={initialEntries}><VideoMeetEntry /></Router>
  </React.StrictMode>
);
