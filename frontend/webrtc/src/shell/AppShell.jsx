import { useEffect, useRef } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useTheme } from "../design/theme.jsx";
import { base } from "../screening/fixtures.js";
import "../design/tokens.css";
import "../design/aurora.css";
import "./shell.css";
import { Brand, Icon } from "./Icon.jsx";
import ThemeToggle from "./ThemeToggle.jsx";

const nav = [["home", "Home", "home"], ["meetings", "Meetings", "video"], ["follow-ups", "Follow-ups", "task"], ["account", "Account", "user"]];

// Floating glass sidebar on desktop; a floating bottom tab bar on phones (see shell.css).
export default function AppShell({ username, preview, busy, error, onSignOut, children }) {
  const { resolved } = useTheme();
  const { pathname } = useLocation();
  const root = useRef(null);
  useEffect(() => {
    root.current?.querySelector("main h1")?.focus({ preventScroll: true });
    if (window.scrollY) window.scrollTo(0, 0);
  }, [pathname]);
  return <div className="ad-root ad-app" data-theme={resolved} ref={root}>
    <a className="ad-skip" href="#ad-main" onClick={e => { e.preventDefault(); root.current?.querySelector("main")?.focus(); }}>Skip to content</a>
    <aside className="ad-glass ad-side">
      <Link className="ad-brand ad-side-brand" to={base + "/home"}><Brand /></Link>
      <nav className="ad-nav" aria-label="VideoMeet">
        {nav.map(([path, label, icon]) => <NavLink key={path} className="ad-nav-item" to={base + "/" + path}><Icon name={icon} /><span>{label}</span></NavLink>)}
      </nav>
      <div className="ad-side-foot">
        <ThemeToggle />
        <div className="ad-me">
          <span className="ad-ava" aria-hidden="true">{username.charAt(0).toUpperCase()}</span>
          <div className="ad-me-name">
            <strong>{username}</strong>
            {preview && <span className="ad-small">Sample account</span>}
          </div>
          <button type="button" className="ad-btn ad-btn--ghost ad-btn--sm ad-signout" disabled={busy} onClick={onSignOut}><Icon name="logout" /><span>Sign out</span></button>
        </div>
      </div>
    </aside>
    <main className="ad-main" id="ad-main" tabIndex={-1}>
      {error && <p className="ad-alert" role="alert">{error}</p>}
      {children}
    </main>
  </div>;
}
