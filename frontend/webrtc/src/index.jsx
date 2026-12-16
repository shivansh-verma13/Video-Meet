import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import App from "./App.jsx";
import { BrowserRouter, HashRouter, MemoryRouter, useNavigate } from "react-router-dom";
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

function VideoMeetEntry() {
  const [attempt, setAttempt] = useState(0);
  const [authUnavailable, setAuthUnavailable] = useState(false);
  const navigate = useNavigate();
  const [appProps, setAppProps] = useState(offlinePreview || (publicPortfolio && !netlifyAuth) ? { portfolio } : null);

  useEffect(() => {
    if (offlinePreview || (publicPortfolio && !netlifyAuth)) return undefined;
    let active = true;
    const controller = new AbortController();
    const deadline = window.setTimeout(() => {
      controller.abort();
      if (netlifyAuth) setAuthUnavailable(true);
      else setAppProps({});
    }, netlifyAuth ? 12000 : 3500);
    loadVideoMeetConfig({
      origin: window.location.origin, fetchImpl: (...args) => window.fetch(...args), signal: controller.signal,
      requireNetlifyAuth: netlifyAuth,
    }).then(props => {
      window.clearTimeout(deadline);
      if (active && !controller.signal.aborted) setAppProps(props);
    }, () => {
      window.clearTimeout(deadline);
      if (active) setAuthUnavailable(true);
    });
    return () => { active = false; window.clearTimeout(deadline); controller.abort(); };
  }, [attempt]);

  if (!appProps && authUnavailable) return <main className="sr-page">
    <h1>VideoMeet accounts aren’t ready yet</h1>
    <p role="status">The account service may be waking up. Retry or open the sample without signing in.</p>
    <button type="button" onClick={() => { setAuthUnavailable(false); setAttempt(n => n + 1); }}>Retry connection</button>{" "}
    <button type="button" onClick={() => { setAppProps({ portfolio }); navigate("/screening/room", { replace: true }); }}>Open sample</button>
  </main>;
  if (!appProps) return <p role="status">{netlifyAuth ? "Connecting to VideoMeet accounts…" : "Opening VideoMeet…"}</p>;
  return <App {...appProps} />;
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <Router initialEntries={initialEntries}><VideoMeetEntry /></Router>
  </React.StrictMode>
);
