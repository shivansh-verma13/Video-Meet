import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useTheme } from "../design/theme.jsx";
import { base } from "../screening/fixtures.js";
import { Brand, Icon } from "../shell/Icon.jsx";
import ThemeToggle from "../shell/ThemeToggle.jsx";
import "../design/tokens.css";
import "../design/aurora.css";
import "../design/lights.css";
import "./open-stage.css";

// The call root scopes the dark tokens with data-theme="dark". The person's saved theme
// (ThemeProvider) is never written: lights "up" simply returns to it.
const LightsContext = createContext({ set: () => {} });
export const useLights = () => useContext(LightsContext);

// No matchMedia (very old or headless browsers) is treated like reduced motion: switch instantly.
const reducedMotion = () => typeof window.matchMedia !== "function" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
// Typed custom properties let the browser crossfade the tokens. Without them the swap is covered by a veil.
const canTween = () => typeof window.CSS !== "undefined" && typeof window.CSS.registerProperty === "function";
const CUE_MS = 1200;
const VEIL_MS = 260;

export default function LiveFrame({ homeLink = false, children }) {
  const { resolved } = useTheme();
  const [down, setDown] = useState(false);
  // shownDown lags `down` only on the veil fallback, so the theme flips while the screen is covered.
  const [shownDown, setShownDown] = useState(false);
  const [cue, setCue] = useState(null);
  const [veil, setVeil] = useState(false);
  const [announce, setAnnounce] = useState("");
  const previous = useRef(false);
  const timers = useRef([]);
  const reduce = useRef(reducedMotion());
  const tween = useRef(canTween());
  const root = useRef(null);

  const set = useCallback(next => setDown(Boolean(next)), []);
  const lights = useMemo(() => ({ set }), [set]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  useEffect(() => {
    if (previous.current === down) return; // also covers the StrictMode double run
    previous.current = down;
    reduce.current = reducedMotion();
    tween.current = canTween();
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setAnnounce(down ? "Lights down. Call mode." : "Lights up. Back to your workspace.");
    if (reduce.current) { setShownDown(down); setCue(null); setVeil(false); return; }
    setCue(down ? "down" : "up");
    timers.current.push(setTimeout(() => setCue(null), CUE_MS));
    if (tween.current) { setShownDown(down); return; }
    setVeil(true);
    timers.current.push(setTimeout(() => setShownDown(down), VEIL_MS));
    timers.current.push(setTimeout(() => setVeil(false), VEIL_MS + 40));
  }, [down]);

  const dark = shownDown;
  return <LightsContext.Provider value={lights}>
    <div className="ad-root ad-live" ref={root} data-theme={dark ? "dark" : resolved} data-lights={dark ? "down" : "up"}
      data-tween={reduce.current ? "off" : tween.current ? "yes" : "no"}>
      <a className="ad-skip" href="#ad-live-main" onClick={e => { e.preventDefault(); root.current?.querySelector("main")?.focus(); }}>Skip to content</a>
      <header className="ad-live-bar">
        <Link className="ad-brand" to={base + (homeLink ? "/home" : "")} aria-label="VideoMeet"><Brand /></Link>
        <div className="ad-live-bar-right">
          <ThemeToggle iconsOnly />
          {homeLink && <Link className="ad-btn ad-btn--ghost ad-btn--sm" to={base + "/home"}><Icon name="back" />Back to Home</Link>}
        </div>
      </header>
      <main className="ad-live-main" id="ad-live-main" tabIndex={-1}>{children}</main>
      <div className={"ad-cue" + (cue ? " ad-cue--on" : "")} aria-hidden="true">
        <Icon name={cue === "up" ? "sun" : "moon"} />
        <div><strong>{cue === "up" ? "Lights up" : "Lights down"}</strong><span>{cue === "up" ? "Back to your workspace" : "Call mode"}</span></div>
      </div>
      <div className={"ad-veil" + (veil ? " ad-veil--on" : "")} aria-hidden="true" />
      <div className="ad-sr" aria-live="polite">{announce}</div>
    </div>
  </LightsContext.Provider>;
}
