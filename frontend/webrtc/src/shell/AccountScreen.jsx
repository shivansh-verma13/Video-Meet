import { Link } from "react-router-dom";
import { base } from "../screening/fixtures.js";
import { Icon } from "./Icon.jsx";

// The one place for account actions. Signed-in people never see the sign-in form again.
export default function AccountScreen({ auth, preview, accountDeletionEnabled = false }) {
  const username = auth.session.user.username;
  const showError = auth.error && ["logout", "deleteAccount"].includes(auth.error.kind);
  return <>
    <header>
      <h1 tabIndex={-1}>VideoMeet account</h1>
      <p className="ad-lead">Signed in {preview ? "to the sample " : "to "}VideoMeet as <strong>{username}</strong>.</p>
    </header>
    {showError && <p className="ad-alert" role="alert">{auth.error.message}</p>}
    {auth.busy === "logout" && <p role="status" className="ad-small">Signing out…</p>}
    <div className="ad-account">
      <section className="ad-glass ad-account-block" aria-labelledby="ad-acct-you">
        <h2 id="ad-acct-you">You</h2>
        <dl className="ad-facts">
          <div><dt>Username</dt><dd>{username}</dd></div>
          {preview && <div><dt>Account type</dt><dd>Sample account. It lasts until you reload.</dd></div>}
        </dl>
        <p className="ad-muted">Notes has its own sign-in. Connecting Notes is optional and only needed to save a recap there.</p>
        <div className="ad-account-actions">
          <button type="button" className="ad-btn" disabled={Boolean(auth.busy)} onClick={auth.logout}><Icon name="logout" />{auth.busy === "logout" ? "Signing out…" : "Sign out of VideoMeet"}</button>
        </div>
      </section>
      {!preview && accountDeletionEnabled === true && <section className="ad-glass ad-account-block" aria-labelledby="ad-acct-del">
        <h2 id="ad-acct-del">Delete account</h2>
        <details>
          <summary>Delete VideoMeet account</summary>
          <p>This permanently deletes your VideoMeet account and signs you out. It does not delete your Notes account.</p>
          <form className="ad-auth-form" onSubmit={e => {
            e.preventDefault();
            const field = e.currentTarget.elements.deletePassword;
            const password = field.value;
            field.value = "";
            auth.deleteAccount({ password });
          }}>
            <label className="ad-label" htmlFor="sr-delete-password">Confirm with your VideoMeet password</label>
            <input className="ad-field" id="sr-delete-password" name="deletePassword" type="password" autoComplete="current-password" maxLength={256} required />
            <button type="submit" className="ad-btn ad-btn--danger" disabled={Boolean(auth.busy)}>{auth.busy === "deleteAccount" ? "Deleting account…" : "Permanently delete my VideoMeet account"}</button>
          </form>
        </details>
      </section>}
    </div>
    <p className="ad-small ad-account-back"><Link to={base + "/home"}>Back to Home</Link></p>
  </>;
}
