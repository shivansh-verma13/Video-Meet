import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, Route, Routes, useLocation, useParams } from "react-router-dom";
import { useTheme } from "../design/theme.jsx";
import AppShell from "../shell/AppShell.jsx";
import { AppLoading, AuthFrame, signedInTarget } from "../shell/AuthFrame.jsx";
import AccountScreen from "../shell/AccountScreen.jsx";
import RecapScreen from "../shell/RecapScreen.jsx";
import SampleFrame from "../shell/SampleFrame.jsx";
import LiveFrame from "../live/LiveFrame.jsx";
import { FollowUps, Home, Meetings } from "../shell/screens.jsx";
import { base, decisions, defaultRecap, sampleNotePath, source, recordSource, sampleMeeting } from "./fixtures.js";
import "./screening.css";
import { OpenRoomLanding, RoomBrand, RoomPlaque } from "./OpenRoom.jsx";
import { startNotesExport } from "../meeting-note/export-handoff.mjs";
import VideoMeetSignIn, { useVideoMeetSession } from "./VideoMeetSignIn.jsx";
import { createSampleVideoMeetAuth } from "./videoMeetAuth.js";
import { validSignalingOrigin } from "../live/live-config";
import sampleMaya from "./sample-maya.webp";
import { InlineLoading } from "./LoadingStatus.jsx";
import { PublicMeetingHistory } from "./PublicMeetingHistory.jsx";
import LiveRecapScreen from "../shell/LiveRecapScreen.jsx";

const ScreeningLiveCall = lazy(() => import("../live/ScreeningLiveCall"));

// /screening/recap/:roomId?epoch=<id>, opened from "Review draft recap" in meeting history.
function RecapRoute({ client }) {
  const { roomId } = useParams();
  const epoch = new URLSearchParams(useLocation().search).get("epoch") ?? "";
  return <LiveRecapScreen key={roomId + epoch} client={client} roomId={roomId} epoch={epoch} />;
}

function ButtonLink({ to, children, secondary, ...rest }) {
  return <Link className={"sr-button" + (secondary ? " sr-secondary" : "")} to={to} {...rest}>{children}</Link>;
}
function Header({ eyebrow, title, children }) {
  return <header className="sr-heading">{eyebrow && <p className="sr-kicker">{eyebrow}</p>}<h1 tabIndex={-1}>{title}</h1>{children}</header>;
}
function Stage({ context, camera }) {
  const active = context === "call";
  const image = useRef(null);
  const [imageState, setImageState] = useState("loading");
  useLayoutEffect(() => {
    const node = image.current;
    if (node?.complete) setImageState(node.naturalWidth > 0 ? "ready" : "unavailable");
  }, []);
  const labels = { room: "Sample meeting", call: "Illustrative still · No live video" };
  return <figure className={"sr-stage sr-stage-" + context} data-sample-image={imageState}>
    <img ref={image} src={sampleMaya} width="1400" height="933" alt="Illustrative sample meeting still; not an actual participant"
      onLoad={() => setImageState("ready")} onError={() => setImageState("unavailable")} />
    {imageState !== "ready" && <div className="vm-sample-image-status">
      {imageState === "loading" ? <InlineLoading>Loading sample image…</InlineLoading> :
        <p role="status" className="vm-sample-image-error">Sample image unavailable. You can still use this demo.</p>}
    </div>}
    {context === "room" && <span className="sr-stage-top">{sampleMeeting.speaker} is in the sample room</span>}
    <figcaption className="sr-stage-chip">{labels[context]}</figcaption>
    {active && <span className="sr-self">You · Camera {camera ? "on (simulated)" : "off"}</span>}
  </figure>;
}
function Controls({ mic, camera, setMic, setCamera, active }) {
  return <div className={active ? "sr-controls sr-toolbar" : "sr-controls"} role="group" aria-label="Meeting controls">
    <button className="sr-button sr-secondary" type="button" aria-pressed={mic} onClick={() => setMic(!mic)}>Mic {mic ? "on" : "off"}</button>
    <button className="sr-button sr-secondary" type="button" aria-pressed={camera} onClick={() => setCamera(!camera)}>Camera {camera ? "on" : "off"}</button>
    {active && <ButtonLink className="sr-button sr-leave" to={base + "/record"}>Leave meeting</ButtonLink>}
  </div>;
}
// `savedLists`: this deployment lists saved meetings and follow-ups on the app screens, so none are claimed empty here.
function AccountWorkspace({ username, liveAvailable, historyClient, savedLists }) {
  return <>
    <Header eyebrow="VideoMeet account" title="My workspace"><p>Signed in as <strong>{username}</strong>.</p></Header>
    <div className="or-workroom">
      <RoomPlaque label="Your workspace" title="Your meeting room." status={liveAvailable ? "Live access available" : "No room open"} />
      <section className="or-workroom-details">
        <h2>Meetings</h2>
        {!historyClient&&<p>No meetings yet.</p>}
        {liveAvailable ? <ButtonLink to={base + "/live"}>Join a live call</ButtonLink> : <p>Live calls aren’t enabled in this release.</p>}
        <ButtonLink to={base + "/workspace"} secondary>Explore the fictional sample</ButtonLink>
      </section>
    </div>
    {historyClient&&<PublicMeetingHistory client={historyClient}/> }
    <section className="or-followups"><h2>Follow-ups</h2>{savedLists ? <p><Link to={base + "/follow-ups"}>See your follow-ups</Link></p> : <p>No follow-ups yet.</p>}</section>
  </>;
}

function Workspace() {
  return <>
    <Header eyebrow="Sample workspace / Monday, 14 December" title="Today at Lantern Gallery" />
    <div className="or-workroom">
      <RoomPlaque label={sampleMeeting.venue + " / Sample"} title={sampleMeeting.title} status="2:00 PM IST · 30 minutes" />
      <section className="or-workroom-details">
        <h2>Next on the calendar</h2>
        <p>{sampleMeeting.speaker} and you. Set up the audio guide before opening night.</p>
        <ButtonLink to={base + "/room"}>Open meeting room</ButtonLink>
      </section>
    </div>
    <section className="or-followups"><h2>Follow-ups</h2><ul className="sr-list"><li><div><strong>Share the entrance sign proof</strong><small>{source.meeting}</small></div><small>Due today</small></li><li><div><strong>Confirm the print deadline</strong><small>{sampleMeeting.title}</small></div><small>Awaiting reply</small></li></ul><Link to={base + "/record"}>Review sample recap</Link></section>
  </>;
}
function Room({ controls }) {
  return <><Header eyebrow={"Pre-meeting / " + sampleMeeting.venue} title={sampleMeeting.title}><p>Today, 2:00 PM IST · 30 minutes</p></Header><div className="sr-grid sr-room">
    <Stage context="room" /><section className="sr-section sr-setup"><h2>Ready to join?</h2><Controls {...controls} /><ButtonLink className="sr-button sr-full" to={base + "/call"}>Join meeting</ButtonLink>
      <p role="status">Mic {controls.mic ? "on" : "off"} · Camera {controls.camera ? "on" : "off"} (simulated)</p>
      <details className="sr-brief"><summary>Meeting brief</summary><h3>Decide today</h3><p>{sampleMeeting.brief}</p><h3>From the last call</h3>
        <blockquote>“{source.text}”</blockquote><details><summary>{source.meeting} · {source.timestamp}</summary><p>{source.speaker} · 12 December. Sample transcript excerpt.</p></details>
      </details>
    </section></div></>;
}
function Call({ controls, consent, setConsent }) {
  return <><div className="sr-call-title"><Header title={sampleMeeting.title} /><p role="status">Sample connected · Transcript off</p></div><div className="sr-grid sr-call">
    <section><Stage context="call" camera={controls.camera} /><Controls {...controls} active /></section>
    <aside className="sr-card"><h2>Participants <small>2</small></h2><ul className="sr-list"><li>{sampleMeeting.speaker}<small>Guest</small></li><li>You<small>Host</small></li></ul>
      <details className="sr-brief sr-consent"><summary>Transcript consent</summary><p>Everyone must agree before transcription starts. Nothing is recorded in this preview.</p>
        <button type="button" className="sr-button sr-secondary" onClick={() => setConsent(true)} disabled={consent}>Preview consent request</button>
        {consent && <p role="status">Consent request sent in this preview. Transcript remains off.</p>}
      </details>
    </aside>
  </div></>;
}
function Connection({ approval, saved, connected, setConnected, save }) {
  const displayed = saved || approval;
  return <><Header eyebrow={sampleMeeting.title + " / Export recap"} title="Take the recap with you."><p>Preview keeping an approved copy of the gallery recap in Notes.</p></Header><div className="sr-grid">
    <section className="sr-section"><h2>Notes connection</h2><p>Optional. Only needed to save a recap to Notes. You can keep using VideoMeet without connecting Notes.</p>
      <p role="status">{connected ? "Sample Notes connected. No real account is linked." : "Notes is not connected in this preview."}</p>
      <div className="sr-actions">
        <button type="button" className="sr-button" onClick={() => setConnected(!connected)} aria-pressed={connected}>{connected ? "Disconnect sample Notes" : "Connect Notes"}</button>
        <ButtonLink to={base + "/record"} secondary>Back to recap</ButtonLink>
      </div>
      {!approval && !saved && <p>Approve your recap before saving it to Notes.</p>}
      {approval && !saved && <button type="button" className="sr-button" disabled={!connected} onClick={save}>Confirm save</button>}
      {saved && <><p role="status">Saved one sample note.</p><ButtonLink to={sampleNotePath}>Open saved sample note</ButtonLink></>}
    </section>
    <aside className="sr-paper sr-export"><small>VideoMeet → Notes</small><h2>{sampleMeeting.title}</h2>{!displayed && <><ul><li>Approved recap</li><li>Selected follow-ups</li><li>Link to the meeting</li></ul><p>Keep the recap in VideoMeet if you skip this step.</p></>}{displayed && <><p>{displayed.body}</p><h3>Selected follow-ups</h3>{displayed.tasks.length ? <ul>{displayed.tasks.map(x => <li key={x.id}>{x.text}</li>)}</ul> : <p>No follow-ups selected.</p>}</>}</aside>
  </div></>;
}

function asExportSnapshot(approval) {
  const tasks = approval.tasks.map(task => task.text);
  return {
    title: approval.title,
    body: tasks.length ? approval.body + "\n\nSelected follow-ups:\n" + tasks.map(task => "• " + task).join("\n") : approval.body,
    sources: approval.sources,
    tasks,
  };
}

function ExportPilot({ approval, userId, client, approvedExport }) {
  const signedIn = Boolean(userId);
  const active = useRef(null);
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState("");
  useEffect(() => () => active.current?.abort(), []);
  const openNotes = async () => {
    if (!approval || !signedIn || active.current) return;
    const control = new AbortController();
    active.current = control;
    setPending(true);
    setStatus("Review the recap in Notes. Nothing has been saved yet.");
    try {
      const { outcome } = await startNotesExport({
        windowRef: client.windowRef ?? window,
        notesOrigin: client.notesOrigin,
        proposalId: approval.proposalId,
        createRequest: async ({ signal }) => {
          const snapshot = asExportSnapshot(approval);
          let existing = approvedExport.current;
          if (!existing || existing.approval !== approval || existing.userId !== userId || existing.client !== client) {
            const result = await client.approveRecap(snapshot, signal);
            if (signal.aborted || !/^[a-zA-Z0-9_-]{8,100}$/.test(result?.proposalId ?? "")) throw new Error("Missing approved VideoMeet proposal");
            approvedExport.current = existing = { approval, userId, client, proposalId: result.proposalId };
          }
          return client.createRequest({ proposalId: existing.proposalId, signal });
        },
        signal: control.signal,
        timeoutMs: 120000,
      });
      if (control.signal.aborted) return;
      const messages = {
        saved: "Saved in Notes. The note link is in the Notes window.",
        declined: "Not saved. Your recap is still here.",
        expired: "The Notes request expired. You can open a new one.",
        "popup-blocked": "Your browser blocked the Notes window. Allow popups for this preview or keep the recap here.",
        failed: "Could not open the Notes approval. Your recap is still here.",
      };
      setStatus(messages[outcome] ?? messages.failed);
    } catch {
      if (!control.signal.aborted) setStatus("Could not open the Notes approval. Your recap is still here.");
    } finally {
      if (active.current === control) {
        active.current = null;
        if (!control.signal.aborted) setPending(false);
      }
    }
  };
  return <><Header eyebrow={sampleMeeting.title + " / Export recap"} title="Take the recap with you."><p>Optional. VideoMeet and Notes have separate sign-ins.</p></Header>
    <div className="sr-grid"><section className="sr-section"><h2>Notes connection</h2>
      {!signedIn && <><p>Sign in to VideoMeet to prepare an export. You can keep using VideoMeet without Notes.</p><ButtonLink to={base + "/sign-in"} state={{ fromNotesExport: true }}>Sign in to VideoMeet</ButtonLink></>}
      {signedIn && !approval && <p>Approve the recap before opening Notes.</p>}
      {signedIn && approval && <button type="button" className="sr-button" disabled={pending} onClick={openNotes}>Open Notes to review</button>}
      <p role="status">{status}</p><ButtonLink to={base + "/record"} secondary>Back to recap</ButtonLink>
    </section><aside className="sr-paper sr-export">{approval && <><h2>Recap to review in Notes</h2><p>{approval.body}</p><h3>Selected follow-ups</h3>{approval.tasks.length ? <ul>{approval.tasks.map(task => <li key={task.id}>{task.text}</li>)}</ul> : <p>No follow-ups selected.</p>}</>}
    <h3>Nothing is saved without your approval in Notes</h3><p>If you skip or close the Notes window, your recap stays in VideoMeet.</p></aside></div></>;
}

function NotesUnavailable() {
  return <><Header eyebrow={sampleMeeting.title + " / Export recap"} title="Take the recap with you.">
    <p>Saving to Notes isn’t available in this build. You can keep using VideoMeet without connecting Notes.</p>
  </Header><ButtonLink to={base + "/record"} secondary>Back to recap</ButtonLink></>;
}

function PortfolioAccess({ kind, portfolio }) {
  const live = kind === "live";
  const url = live ? portfolio.liveUrl : portfolio.signInUrl;
  return <>
    <Header eyebrow="VideoMeet / Portfolio" title={live ? "Live call access" : "Create an account or sign in"}>
      <p>{url ? (live ? "Real calling is separate from the sample and may be limited by availability." : "Continue to the separate VideoMeet account site. The sample still works without signing in, and signing in does not enable live calls from this demo.") :
        live ? "Live calls aren’t available from this demo. You can still explore the full sample meeting without signing in." :
        "Public sign-in isn’t available from this demo. You can explore the full sample meeting without an account."}</p>
    </Header>
    <div className="sr-actions">
      <ButtonLink to={base + "/room"}>Try a sample meeting</ButtonLink>
      {url && <a href={url} className="sr-button sr-secondary" rel="noreferrer">{live ? "Open live access" : "Continue to VideoMeet accounts"}</a>}
    </div>
  </>;
}

export default function ScreeningRoom({ productMode, authClient, exportClient, liveCallConfig, portfolio, signupEnabled, accountDeletionEnabled = false } = {}) {
  const [sampleAuth] = useState(createSampleVideoMeetAuth);
  const client = authClient ?? sampleAuth;
  const auth = useVideoMeetSession(client);
  const accountWorkspace = productMode && !client.preview && !portfolio;
  const liveAvailable = !client.preview && validSignalingOrigin(liveCallConfig?.signalingUrl);
  const signedIn = liveAvailable && Boolean(auth.session?.authenticated);
  const location = useLocation();
  // Built only where saved meeting history exists, because a draft can only come from kept lines.
  const recapClient = useMemo(() => liveCallConfig?.recapClient ?? null, [liveCallConfig]);
  const liveRoom = auth.busy === "session" ? <InlineLoading>Checking your VideoMeet session…</InlineLoading> :
    signedIn ? <Suspense fallback={<InlineLoading>Opening live call…</InlineLoading>}><ScreeningLiveCall {...liveCallConfig} callLinks={Boolean(liveCallConfig?.createCall)} /></Suspense> :
      <section className="ad-live-gate ad-glass">
        <h1 tabIndex={-1}>Sign in to join a live call</h1>
        <p className="ad-muted">Use a VideoMeet account. You don’t need a Notes account to call.</p>
        <div className="ad-live-gate-actions"><Link className="ad-btn ad-btn--pri" to={base + "/sign-in"} state={{ from: base + "/live" + location.search }}>Sign in to VideoMeet</Link>
          <Link className="ad-btn" to={base + "/room"}>Try a sample meeting</Link></div>
      </section>;
  const layout = useRef(null);
  const approvedExport = useRef(null);
  const signingOut = useRef(false);
  const { resolved: theme } = useTheme();
  const [mic, setMic] = useState(false);
  const [camera, setCamera] = useState(false);
  const [consent, setConsent] = useState(false);
  const [draft, setDraft] = useState(defaultRecap);
  const [selected, setSelected] = useState(decisions.map(x => x.id));
  const [approval, setApproval] = useState(null);
  const [connected, setConnected] = useState(false);
  const [saved, setSaved] = useState(null);
  useEffect(() => {
    layout.current?.querySelector("h1")?.focus({ preventScroll: true });
    if (window.scrollY) window.scrollTo(0, 0);
    if (location.pathname !== base + "/call") setConsent(false);
  }, [location.pathname]);
  const controls = { mic, camera, setMic, setCamera };
  const edit = value => { setDraft(value); setApproval(null); };
  const toggle = id => { setSelected(xs => xs.includes(id) ? xs.filter(x => x !== id) : [...xs, id]); setApproval(null); };
  // Shared proposal envelope. The preview never calls the MCP or Notes service.
  const approve = () => { if (draft.trim()) setApproval({ proposalId: "after-hours-screening-fixture-v1", title: sampleMeeting.title, body: draft.trim(), sources: [{ meetingId: recordSource.meetingId, segmentId: recordSource.segmentId }], tasks: decisions.filter(x => selected.includes(x.id)) }); };
  const save = () => { if (connected && approval) setSaved(current => current ?? approval); };
  const current = location.pathname.replace(/\/$/, "");
  const isAccountPage = accountWorkspace && ["/my-workspace", "/sign-in", "/sign-up"].some(route => current === base + route);
  const isLiveRoom = liveAvailable && current === base + "/live";
  const isSamplePage = ["/workspace", "/room", "/call", "/record", "/notes", "/notes/sample"].some(route => current === base + route);
  const authenticated = Boolean(auth.session?.authenticated);
  useEffect(() => { if (authenticated) signingOut.current = false; }, [authenticated]);
  const appScreen = !portfolio && (["/home", "/meetings", "/follow-ups", "/account"].some(route => current === base + route) || (recapClient && current.startsWith(base + "/recap/")));
  const isAuthPage = !portfolio && (current === base + "/sign-in" || current === base + "/sign-up");
  // Signed-in people go on to where they were headed (or Home). The sign-in form never shows an account view.
  const signInPage = signup => authenticated
    ? <Navigate to={signedInTarget(location.state)} replace />
    : <VideoMeetSignIn key={signup ? "sign-up" : "sign-in"} auth={auth} preview={Boolean(client.preview)} signupEnabled={signupEnabled} accountDeletionEnabled={accountDeletionEnabled} liveAvailable={liveAvailable} fromNotesExport={location.state?.fromNotesExport === true} signup={signup} />;
  if (isAuthPage) return <AuthFrame><Routes><Route path="sign-in" element={signInPage(false)} /><Route path="sign-up" element={signInPage(true)} /></Routes></AuthFrame>;
  if (appScreen) {
    if (!authenticated) {
      if (auth.busy === "session") return <AppLoading theme={theme} />;
      return signingOut.current ? <Navigate to={base} replace /> : <Navigate to={base + "/sign-in"} state={{ from: location.pathname + location.search }} replace />;
    }
    const logoutError = auth.error?.kind === "logout" ? auth.error.message : null;
    return <AppShell username={auth.session.user.username} preview={Boolean(client.preview)} busy={Boolean(auth.busy)} error={logoutError} onSignOut={() => { signingOut.current = true; auth.logout(); }}>
      <Routes>
        <Route path="home" element={<Home username={auth.session.user.username} preview={Boolean(client.preview)} liveAvailable={liveAvailable} createCall={liveCallConfig?.createCall} recapClient={recapClient} />} />
        <Route path="meetings" element={<Meetings preview={Boolean(client.preview)} historyClient={liveCallConfig?.publicHistoryClient} recapClient={recapClient} />} />
        {recapClient && <Route path="recap/:roomId" element={<RecapRoute client={recapClient} />} />}
        <Route path="follow-ups" element={<FollowUps preview={Boolean(client.preview)} recapClient={recapClient} />} />
        <Route path="account" element={<AccountScreen auth={{ ...auth, logout: () => { signingOut.current = true; auth.logout(); } }} preview={Boolean(client.preview)} accountDeletionEnabled={accountDeletionEnabled} />} />
      </Routes>
    </AppShell>;
  }
  if (current === base + "/record") {
    if (auth.busy === "session") return <AppLoading theme={theme} />;
    const recap = <RecapScreen draft={draft} edit={edit} approve={approve} approval={approval} selected={selected} toggle={toggle} exportUnavailable={productMode && !exportClient} />;
    return authenticated && !portfolio
      ? <AppShell username={auth.session.user.username} preview={Boolean(client.preview)} busy={Boolean(auth.busy)} error={null} onSignOut={() => { signingOut.current = true; auth.logout(); }}>{recap}</AppShell>
      : <SampleFrame>{recap}</SampleFrame>;
  }
  if (isLiveRoom) return <LiveFrame homeLink={authenticated}>{liveRoom}</LiveFrame>;
  return <div className="sr-shell or-shell" ref={layout}>
    <a className="sr-skip" href="#sr-main" onClick={e => { e.preventDefault(); layout.current?.querySelector("main")?.focus(); }}>Skip to content</a>
    <header className="sr-top">
      {isLiveRoom ? <Link className="sr-brand" to={base}><i aria-hidden="true" />VideoMeet</Link> : <RoomBrand />}
      <nav className="sr-account-links" aria-label="VideoMeet account">
        {current !== base && !isLiveRoom && (portfolio ? portfolio.liveUrl : liveAvailable) && <Link to={base + "/live"}>{portfolio ? "Live call access" : "Join a live call"}</Link>}
        {portfolio?.signInUrl ? <Link to={base + "/sign-in"}>Create account / Sign in</Link> : !portfolio && <>
          {authenticated && <Link to={base + "/home"}>Home</Link>}
          {accountWorkspace && authenticated && <Link to={base + "/my-workspace"}>My workspace</Link>}
          <Link to={base + "/sign-in"}>{authenticated ? "VideoMeet account" : "Sign in"}</Link>
          {accountWorkspace && !authenticated && signupEnabled === true && <Link className="sr-button sr-secondary" to={base + "/sign-up"}>Create account</Link>}
        </>}
      </nav>
    </header>
    {isSamplePage && <div className="or-sample-strip"><span>Fictional sample · No live media</span><Link to={base}>Exit sample</Link></div>}
    <main className="sr-main" id="sr-main" tabIndex={-1}>
      <Routes>
        <Route index element={<OpenRoomLanding portfolio={portfolio} accountWorkspace={accountWorkspace} authenticated={authenticated} signupEnabled={signupEnabled === true} liveAvailable={liveAvailable} />} />
        <Route path="sign-in" element={portfolio ? <PortfolioAccess kind="sign-in" portfolio={portfolio} /> : signInPage(false)} />
        <Route path="sign-up" element={portfolio ? <PortfolioAccess kind="sign-in" portfolio={portfolio} /> : signInPage(true)} />
        {portfolio ? <Route path="live" element={<PortfolioAccess kind="live" portfolio={portfolio} />} /> : liveAvailable && <Route path="live" element={liveRoom} />}
        <Route path="workspace" element={<Workspace />} />
        {accountWorkspace && <Route path="my-workspace" element={auth.busy === "session" ? <InlineLoading>Checking your VideoMeet session…</InlineLoading> : auth.session?.authenticated ? <AccountWorkspace username={auth.session.user.username} liveAvailable={liveAvailable} historyClient={liveCallConfig?.publicHistoryClient} savedLists={Boolean(recapClient?.list)} /> : <Navigate to={base + "/sign-in"} replace />} />}
        <Route path="room" element={<Room controls={controls} />} />
        <Route path="call" element={<Call controls={controls} consent={consent} setConsent={setConsent} />} />
        <Route path="notes" element={exportClient ? <ExportPilot approval={approval} userId={!client.preview && auth.session?.authenticated ? auth.session.user.id : null} client={exportClient} approvedExport={approvedExport} /> : productMode ? <NotesUnavailable /> : <Connection approval={approval} saved={saved} connected={connected} setConnected={setConnected} save={save} />} />
        <Route path="notes/sample" element={saved ? <><Header eyebrow="Saved in sample Notes" title={saved.title} /><article className="sr-paper"><p>{saved.body}</p>{saved.tasks.length > 0 && <ul>{saved.tasks.map(x => <li key={x.id}>{x.text}</li>)}</ul>}</article><p><Link to={base + "/notes"}>Back to Notes connection</Link></p></> : <Navigate to={base + "/notes"} replace />} />
        <Route path="*" element={<Navigate to={base} replace />} />
      </Routes>
    </main>
    <footer className="sr-footer">{liveAvailable && current === base + "/live" ? "Live calling · no recording, recap generation, or Notes connection" : isAccountPage ? "VideoMeet account pilot" : isSamplePage ? "VideoMeet sample · fictional meeting and recap" : portfolio ? "VideoMeet portfolio" : "VideoMeet"}</footer>
  </div>;
}

