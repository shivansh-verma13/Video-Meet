import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import "./index.css";
import App from "./App.jsx";
import { BrowserRouter, MemoryRouter } from "react-router-dom";
import { loadVideoMeetConfig } from "./product-config.js";

const offlinePreview = Boolean(document.querySelector('meta[name="screening-offline-preview"]'));
const Router = offlinePreview ? MemoryRouter : BrowserRouter;
const initialEntries = offlinePreview ? ["/screening"] : undefined;

function VideoMeetEntry() {
  const [appProps, setAppProps] = useState(offlinePreview ? {} : null);

  useEffect(() => {
    if (offlinePreview) return undefined;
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
