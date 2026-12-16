import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import App from "./App.jsx";
import { BrowserRouter, HashRouter, MemoryRouter } from "react-router-dom";
import { publicEntryLink } from "./portfolio.js";
import { loadVideoMeetConfig } from "./product-config.js";

const offlinePreview = Boolean(document.querySelector('meta[name="screening-offline-preview"]'));
const meta = name => document.querySelector('meta[name="' + name + '"]')?.content;
const publicPortfolio = meta("videomeet-portfolio") === "true";
const portfolio = publicPortfolio ? {
  liveUrl: publicEntryLink(meta("videomeet-public-live")),
  signInUrl: publicEntryLink(meta("videomeet-public-signin")),
} : undefined;
const portfolioBrowserRouting = publicPortfolio && meta("videomeet-portfolio-browser-router") === "true";
const Router = publicPortfolio && !portfolioBrowserRouting ? HashRouter : offlinePreview ? MemoryRouter : BrowserRouter;
const initialEntries = offlinePreview ? ["/screening"] : undefined;

function VideoMeetEntry() {
  const [appProps, setAppProps] = useState(offlinePreview || publicPortfolio ? { portfolio } : null);

  useEffect(() => {
    if (offlinePreview || publicPortfolio) return undefined;
    const controller = new AbortController();
    const deadline = window.setTimeout(() => {
      controller.abort();
      setAppProps({});
    }, 3500);
    loadVideoMeetConfig({
      origin: window.location.origin, fetchImpl: (...args) => window.fetch(...args), signal: controller.signal,
    }).then(props => {
      window.clearTimeout(deadline);
      if (!controller.signal.aborted) setAppProps(props);
    });
    return () => { window.clearTimeout(deadline); controller.abort(); };
  }, []);

  if (!appProps) return <p role="status">Opening VideoMeet…</p>;
  return <Router initialEntries={initialEntries}><App {...appProps} /></Router>;
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode><VideoMeetEntry /></React.StrictMode>
);
