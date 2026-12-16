import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { base } from "./fixtures.js";
import { InlineLoading } from "./LoadingStatus.jsx";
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

export default function VideoMeetSignIn({ auth, preview, signup = false, fromNotesExport = false, signupEnabled = true, accountDeletionEnabled = false, workspaceAvailable = false }) {
  const allowSignup = signupEnabled === true;
  const title = signup ? "Create a VideoMeet account" : "Sign in to VideoMeet";
  const signedIn = Boolean(auth.session?.authenticated);
  const showError = auth.error && (auth.error.kind === "session" || (signedIn ? ["logout", "deleteAccount"].includes(auth.error.kind) : auth.error.kind === (signup ? "signup" : "login")));
  const usernameHelp = signup ? "sr-username-help" : undefined;
  const passwordHelp = signup ? "sr-password-help" : undefined;
  return <section className="sr-auth" aria-labelledby="sr-auth-title">
    <header className="sr-heading"><h1 id="sr-auth-title" tabIndex={-1}>{signedIn ? "VideoMeet account" : title}</h1>
      <p>Notes has its own sign-in. Connecting Notes is optional and only needed to save a recap there.</p></header>
    {preview && !signedIn && <p className="sr-auth-demo">Fictional preview. {signup ? <>Use a made-up username and <code>{previewSignupPassword}</code>. The sample account lasts until you reload.</> : <>Use <code>sample-guest</code> and <code>demo-only</code>, or sign in to the sample account you just created.</>} Never enter a real password here.</p>}
    {!preview && signup && allowSignup && !signedIn && <aside className="sr-auth-demo" aria-label="About this account pilot">
      <p><strong>Limited account pilot.</strong> Signups are capped. Live calls and password reset aren’t available in this release.</p>
      <p>VideoMeet stores your username, a password hash, and information needed to keep you signed in. Don’t put personal information in your username or reuse a password from another site.</p>
      {accountDeletionEnabled === true && <p>You can delete your VideoMeet account from account settings.</p>}
    </aside>}
    {auth.busy === "session" && <InlineLoading>Checking your VideoMeet session…</InlineLoading>}
    {auth.busy === "login" && <InlineLoading>Checking your username and password…</InlineLoading>}
    {auth.busy === "signup" && <InlineLoading>Setting up your VideoMeet account…</InlineLoading>}
    {showError && <p role="alert">{auth.error.message}</p>}
    {auth.accountDeleted && <p role="status">Your VideoMeet account was deleted. Your Notes account was not changed.</p>}
    {auth.session?.authenticated
      ? <div><p role="status">Signed in {preview ? "to the sample " : "to "}VideoMeet as <strong>{auth.session.user.username}</strong>.</p>
        {workspaceAvailable && <p className="sr-auth-sample"><Link to={base + "/my-workspace"}>Open my workspace</Link></p>}
        <button type="button" className="sr-button sr-secondary" disabled={Boolean(auth.busy)} onClick={auth.logout}>{auth.busy === "logout" ? "Signing out…" : "Sign out of VideoMeet"}</button>
        {!preview && accountDeletionEnabled === true && <details className="sr-brief">
          <summary>Delete VideoMeet account</summary>
          <p>This permanently deletes your VideoMeet account and signs you out. It does not delete your Notes account.</p>
          <form className="sr-auth-form" onSubmit={e => {
            e.preventDefault();
            const field = e.currentTarget.elements.deletePassword;
            const password = field.value;
            field.value = "";
            auth.deleteAccount({ password });
          }}>
            <label htmlFor="sr-delete-password">Confirm with your VideoMeet password</label>
            <input id="sr-delete-password" name="deletePassword" type="password" autoComplete="current-password" maxLength={256} required />
            <button type="submit" className="sr-button sr-leave" disabled={Boolean(auth.busy)}>{auth.busy === "deleteAccount" ? "Deleting account…" : "Permanently delete my VideoMeet account"}</button>
          </form>
        </details>}
      </div>
      : signup && !allowSignup ? <p>Account creation is not available right now. If you already have a VideoMeet account, you can still sign in.</p>
      : <form className="sr-auth-form" aria-busy={auth.busy === "login" || auth.busy === "signup"} onSubmit={e => {
        e.preventDefault();
        const form = e.currentTarget;
        const data = new FormData(form);
        auth[signup ? "signup" : "login"]({ username: String(data.get("username")).trim(), password: String(data.get("password")) });
        form.elements.password.value = "";
      }}>
        <label htmlFor="sr-username">Username</label><input id="sr-username" name="username" autoComplete={preview ? "off" : "username"} autoCapitalize="none" spellCheck={false} minLength={signup ? 3 : undefined} maxLength={signup ? 64 : 100} pattern={signup ? "[A-Za-z0-9_.\\-]{3,64}" : undefined} aria-describedby={usernameHelp} required />
        {signup && <small id={usernameHelp}>3–64 characters. Use letters, numbers, dots, underscores, or hyphens.</small>}
        <label htmlFor="sr-password">Password</label><input id="sr-password" name="password" type="password" autoComplete={preview ? "off" : signup ? "new-password" : "current-password"} minLength={signup ? 12 : undefined} maxLength={signup ? 256 : 1024} aria-describedby={passwordHelp} required />
        {signup && <small id={passwordHelp}>12–256 characters.</small>}
        <button type="submit" className="sr-button" disabled={Boolean(auth.busy)}>{auth.busy === "signup" ? "Creating account…" : auth.busy === "login" ? "Signing in…" : title}</button>
      </form>}
    {!signedIn && (signup || allowSignup) && <p className="sr-auth-sample"><Link to={base + (signup ? "/sign-in" : "/sign-up")} state={{ fromNotesExport }}>{signup ? "Sign in to VideoMeet" : "Create a VideoMeet account"}</Link></p>}
    {fromNotesExport && <p className="sr-auth-sample"><Link to={base + "/notes"}>Back to Notes export</Link></p>}
    <p className="sr-auth-sample"><Link to={base + "/room"}>{signedIn ? "Open sample meeting" : "Try a sample meeting without signing in"}</Link></p>
  </section>;
}
