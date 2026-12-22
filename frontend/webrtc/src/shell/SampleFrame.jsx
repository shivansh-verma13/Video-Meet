import { useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { useTheme } from "../design/theme.jsx";
import { base } from "../screening/fixtures.js";
import "../design/tokens.css";
import "../design/aurora.css";
import "./shell.css";
import "./recap.css";
import { Brand } from "./Icon.jsx";
import ThemeToggle from "./ThemeToggle.jsx";

// Frame for fictional sample pages when nobody is signed in.
export default function SampleFrame({ children }) {
  const { resolved } = useTheme();
  const root = useRef(null);
  useEffect(() => { root.current?.querySelector("main h1")?.focus({ preventScroll: true }); }, []);
  return <div className="ad-root" data-theme={resolved} ref={root}>
    <header className="ad-sample-top">
      <Link className="ad-brand" to={base} aria-label="VideoMeet, back to start"><Brand /></Link>
      <div className="ad-bar-right">
        <span className="ad-small">Fictional sample · No live media</span>
        <ThemeToggle iconsOnly />
        <Link className="ad-btn ad-btn--ghost ad-btn--sm" to={base}>Exit sample</Link>
      </div>
    </header>
    <main className="ad-sample-main" id="ad-main" tabIndex={-1}>{children}</main>
  </div>;
}
