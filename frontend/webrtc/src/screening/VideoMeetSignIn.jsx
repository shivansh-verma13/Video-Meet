import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { base } from "./fixtures.js";
import { InlineLoading, LoadingMark } from "./LoadingStatus.jsx";
import { previewSignupPassword } from "./videoMeetAuth.js";

export function useVideoMeetSession(client) {
  const [session, setSession] = useState(() => client.initialSession ?? null);
  const [busy, setBusy] = useState(() => client.initialSession ? "" : "session");
  const [error, setError] = useState(null);
  const [accountDeleted, setAccountDeleted] = useState(false);
  const action = useRef(null);
  useEffect(() => {
    const controller = new AbortController();
    setBusy(client.initialSession ? "" : "session");
    setError(null);
    setSession(client.initialSession ?? null);
    setAccountDeleted(false);
    async function check() {
      try {
        const next = await client.session(controller.signal);
        if (!controller.signal.aborted) setSession(next);
      } catch {
        if (!controller.signal.aborted) setError({ kind: "session", message: "Couldn’t check your VideoMeet session. Try again or use the sample meeting." });
      } finally {
        if (!controller.signal.aborted) setBusy("");
      }
    }
    if (!client.initialSession) check();
    return () => { controller.abort(); action.current?.abort(); action.current = null; };
  }, [client]);

  async function run(kind, credentials) {
    if (action.current || busy) return;
    const controller = new AbortController();
    action.current = controller;
    setBusy(kind);
    setAccountDeleted(false);
    setError(null);
    try {
      const next = kind === "logout" ? await client.logout(controller.signal) : await client[kind](credentials, controller.signal);
      if (!controller.signal.aborted) {
        setSession(kind === "logout" || kind === "deleteAccount" ? { authenticated: false } : next);
        if (kind === "deleteAccount") setAccountDeleted(true);
      }
    } catch (err) {
      let message;
      if (err?.code === "TRY_AGAIN_LATER") message = "Too many attempts. Wait a bit and try again.";
      else if (kind === "signup") {
        if (err?.code === "USERNAME_UNAVAILABLE") message = "That username is unavailable. Try another.";
        else if (err?.code === "INVALID_SIGNUP") message = "Check the username and password requirements and try again.";
        else message = "Couldn’t create your VideoMeet account. Try again.";
      } else if (kind === "login") message = "Couldn’t sign in to VideoMeet. Check your username and password and try again.";
      else if (kind === "deleteAccount") message = "Couldn’t confirm account deletion. Check your VideoMeet password and try again.";
      else message = "Couldn’t sign out of VideoMeet. Try again.";
      if (!controller.signal.aborted) setError({ kind, message });
    } finally {
      if (action.current === controller) {
        action.current = null;
        setBusy("");
      }
    }
  }

  return { session, busy, error, accountDeleted, deleteAccount: credentials => run("deleteAccount", credentials), login: credentials => run("login", credentials), signup: credentials => run("signup", credentials), logout: () => run("logout") };
}

export default function VideoMeetSignIn({ auth, preview, signup = false, fromNotesExport = false, signupEnabled = true, accountDeletionEnabled = false, liveAvailable = false }) {
  // Where the person was headed (for example a call link). It survives the switch between sign in and create account.
  const fromState = useLocation().state?.from;
  const from = typeof fromState === "string" ? fromState : null;
  const allowSignup = signupEnabled === true;
  const title = signup ? "Create a VideoMeet account" : "Sign in to VideoMeet";
  // Signed-in people are redirected before this renders; account actions live on the Account screen.
  const showError = auth.error && (auth.error.kind === "session" || auth.error.kind === (signup ? "signup" : "login"));
  const usernameHelp = signup ? "sr-username-help" : undefined;
  const passwordHelp = signup ? "sr-password-help" : undefined;
  return <section className="ad-auth-section" aria-labelledby="sr-auth-title">
    <header><h1 id="sr-auth-title" tabIndex={-1}>{title}</h1>
      <p className="ad-muted">Notes has its own sign-in. Connecting Notes is optional and only needed to save a recap there.</p></header>
    {preview && <p className="ad-note">Fictional preview. {signup ? <>Use a made-up username and <code>{previewSignupPassword}</code>. The sample account lasts until you reload.</> : <>Use <code>sample-guest</code> and <code>demo-only</code>, or sign in to the sample account you just created.</>} Never enter a real password here.</p>}
    {!preview && signup && allowSignup && <aside className="ad-note" aria-label="About this account pilot">
      <p><strong>Limited account pilot.</strong> Signups are capped. {liveAvailable ? "Password reset isn’t" : "Live calls and password reset aren’t"} available in this release.</p>
      <p>VideoMeet stores your username, a password hash, and information needed to keep you signed in. Don’t put personal information in your username or reuse a password from another site.</p>
      {accountDeletionEnabled === true && <p>You can delete your VideoMeet account from account settings.</p>}
    </aside>}
    {auth.busy === "session" && <InlineLoading>Checking your VideoMeet session…</InlineLoading>}
    {auth.busy === "login" && <InlineLoading className="ad-sr">Checking your username and password…</InlineLoading>}
    {auth.busy === "signup" && <InlineLoading className="ad-sr">Setting up your VideoMeet account…</InlineLoading>}
    {showError && <p className="ad-alert" role="alert">{auth.error.message}</p>}
    {auth.accountDeleted && <p role="status">Your VideoMeet account was deleted. Your Notes account was not changed.</p>}
    {signup && !allowSignup ? <p>Account creation is not available right now. If you already have a VideoMeet account, you can still sign in.</p>
      : <form className="ad-auth-form" aria-busy={auth.busy === "login" || auth.busy === "signup"} onSubmit={e => {
        e.preventDefault();
        const form = e.currentTarget;
        const data = new FormData(form);
        auth[signup ? "signup" : "login"]({ username: String(data.get("username")).trim(), password: String(data.get("password")) });
        form.elements.password.value = "";
      }}>
        <label className="ad-label" htmlFor="sr-username">Username</label><input className="ad-field" id="sr-username" name="username" autoComplete={preview ? "off" : "username"} autoCapitalize="none" spellCheck={false} minLength={signup ? 3 : undefined} maxLength={signup ? 64 : 100} pattern={signup ? "[A-Za-z0-9_.\\-]{3,64}" : undefined} aria-describedby={usernameHelp} required />
        {signup && <small id={usernameHelp}>3–64 characters. Use letters, numbers, dots, underscores, or hyphens.</small>}
        <label className="ad-label" htmlFor="sr-password">Password</label><input className="ad-field" id="sr-password" name="password" type="password" autoComplete={preview ? "off" : signup ? "new-password" : "current-password"} minLength={signup ? 12 : undefined} maxLength={signup ? 256 : 1024} aria-describedby={passwordHelp} required />
        {signup && <small id={passwordHelp}>12–256 characters.</small>}
        <button type="submit" className="ad-btn ad-btn--pri ad-btn--lg" disabled={Boolean(auth.busy)}>{(auth.busy === "login" || auth.busy === "signup") && <LoadingMark />}{auth.busy === "signup" ? "Creating account…" : auth.busy === "login" ? "Signing in…" : title}</button>
      </form>}
    <div className="ad-auth-links">
      {(signup || allowSignup) && <p><Link to={base + (signup ? "/sign-in" : "/sign-up")} state={{ fromNotesExport, ...(from && { from }) }}>{signup ? "Sign in to VideoMeet" : "Create a VideoMeet account"}</Link></p>}
      {fromNotesExport && <p><Link to={base + "/notes"}>Back to Notes export</Link></p>}
      <p><Link to={base + "/room"}>Try a sample meeting without signing in</Link></p>
    </div>
  </section>;
}
