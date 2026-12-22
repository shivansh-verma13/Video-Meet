import { forwardRef } from "react";
import { Link } from "react-router-dom";
import { useTheme } from "../design/theme.jsx";
import { base } from "../screening/fixtures.js";
import "../design/tokens.css";
import "../design/aurora.css";
import "./shell.css";
import "./public.css";
import { Brand } from "./Icon.jsx";
import ThemeToggle from "./ThemeToggle.jsx";

// Frame for the public pages: landing, sample meeting, portfolio access and the entry states.
export const PublicFrame = forwardRef(function PublicFrame({ nav, strip, footer, children }, ref) {
  const { resolved } = useTheme();
  return <div className="ad-root ad-public" data-theme={resolved} ref={ref}>
    <a className="ad-skip" href="#sr-main" onClick={e => { e.preventDefault(); e.currentTarget.parentNode.querySelector("main")?.focus(); }}>Skip to content</a>
    <header className="ad-public-bar">
      <Link className="ad-brand" to={base}><Brand /></Link>
      {nav}
      <ThemeToggle iconsOnly />
    </header>
    {strip}
    <main className="ad-public-main" id="sr-main" tabIndex={-1}>{children}</main>
    {footer && <footer className="ad-public-foot">{footer}</footer>}
  </div>;
});
