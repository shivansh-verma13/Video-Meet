import {usePublicMeetingCaptions} from "./usePublicMeetingCaptions.js";
import {PublicMeetingTranscript} from "./PublicMeetingTranscript.jsx";
import { useCallback, useId, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { callLink, isCallId, roomStatusCopy } from "./call-rooms-client.js";
import { observeVideoFrame } from "./observeVideoFrame";
import { base } from "../screening/fixtures";
import { LoadingMark } from "../screening/LoadingStatus.jsx";
import { Icon } from "../shell/Icon.jsx";
import { validSignalingOrigin } from "./live-config";
import { LiveCallContext, LiveCallProvider } from "./LiveCallProvider";
import { useSpeaking } from "./audio-level.js";
import { useLights } from "./LiveFrame.jsx";
import Lobby from "./Lobby.jsx";
import "./open-stage.css";

// Presentation-only adapter. The caller supplies an authorized, call-scoped
// capability. This component never starts recognition or captures/transmits audio.
function TranscriptDrawer({ id, segments, close }) {
  return <aside className="vm-stage-transcript" id={id} aria-label="Transcript">
    <div className="vm-stage-drawer-heading"><h2>Transcript</h2><button className="ad-btn ad-btn--ghost ad-btn--sm ad-icon-btn" type="button" onClick={close} aria-label="Close transcript"><Icon name="close" /></button></div>
    <p className="ad-small">Not saved</p>
    {segments.length ? <ol>{segments.map(line => <li key={line.id}>
      <strong>{line.speaker}</strong>{line.time && <span>{line.time}</span>}
      <p>{line.text}</p>
    </li>)}</ol> : <p>Captions will appear here after both people agree and someone speaks.</p>}
  </aside>;
}

function LiveVideo({ media, muted = false, label, caption, onPlaying, variant, camOff = false, pinned = false, onTogglePin, speaking = false }) {
  const video = useRef(null);
  const latestPlaying = useRef(onPlaying);
  useLayoutEffect(() => { latestPlaying.current = onPlaying; }, [onPlaying]);
  const [playBlocked, setPlayBlocked] = useState(false);

  useLayoutEffect(() => {
    const node = video.current;
    if (!node) return;
    let active = true;
    setPlayBlocked(false);
    if (node.srcObject !== media) node.srcObject = media;
    const requestPlayback = async () => {
      if (!media) return;
      try {
        await node.play();
      } catch (error) {
        if (active && error?.name !== "AbortError") setPlayBlocked(true);
      }
    };
    const cancelFrame = media && !muted ? observeVideoFrame(node, media, () => latestPlaying.current?.()) : null;
    requestPlayback();
    return () => {
      active = false;
      cancelFrame?.();
      if (node.srcObject === media) node.srcObject = null;
    };
  }, [media, muted]);

  const retry = async () => {
    const node = video.current;
    if (!node || node.srcObject !== media) return;
    try {
      await node.play();
      if (video.current === node && node.srcObject === media) setPlayBlocked(false);
    } catch {
      if (video.current === node && node.srcObject === media) setPlayBlocked(true);
    }
  };
  const pinLabel = `${pinned ? "Unpin" : "Pin"} ${variant === "self" ? "my video" : "other participant’s video"}`;
  return <>
    <figure className={`sr-live-feed sr-live-feed--${variant}`} data-pinned={onTogglePin ? pinned : undefined} data-speaking={speaking ? "true" : undefined}><video ref={video} autoPlay playsInline muted={muted} aria-label={label} />
    {camOff && <span className="sr-live-camera-off" role="img" aria-label={variant==="self"?"Your camera is off":"Other participant’s camera is off"}><span className="vm-camera-avatar" aria-hidden="true"><Icon name="user" /></span><small>Camera off</small></span>}
    {onTogglePin && <button type="button" className="vm-stage-pin" aria-label={pinLabel} title={pinLabel} aria-pressed={pinned} onClick={onTogglePin}><Icon name="pin" /></button>}
    <figcaption className="sr-live-feed-label">{caption}</figcaption>
    {playBlocked && !muted && <button type="button" className="ad-btn ad-btn--pri sr-live-play" onClick={retry}>Play participant audio and video</button>}
    </figure>
  </>;
}

function CallTimeRemaining({ expiresAt, shared = false }) {
  const [left, setLeft] = useState(() => Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000)));
  const [warn, setWarn] = useState(false);
  const warned = useRef(false);
  useEffect(() => {
    function tick() {
      const seconds = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
      setLeft(seconds);
      if (shared && seconds > 0 && seconds <= 60 && !warned.current) {
        warned.current = true;
        setWarn(true);
      }
    }
    tick();
    const interval = setInterval(tick, 250);
    return () => clearInterval(interval);
  }, [expiresAt, shared]);
  const label = shared ? "Call time left" : "Your setup time left";
  return <div className="sr-live-deadline">
    <p role="timer" aria-live="off" className="ad-chip ad-mono"><Icon name="clock" />{label}: <strong>{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</strong></p>
    {shared && <div role="status" aria-live="polite" aria-atomic="true" className={warn ? "ad-chip ad-chip--warn" : undefined}>{warn ? "This call ends in a minute or less." : ""}</div>}
  </div>;
}

function CallControls({ stop, leaseExpiresAt, captionCapability, publicCaptionRuntime, join, headingRef, leaving, leave, roomLink, onRoomEnd }) {
  const { room, roomId, call, callClock, dialing, answering, peerConnected, connectionError, callAccepted, callEnded, me, stream, mediaError, remoteStream, remoteCameraOff, markRemoteVideoPlaying, callUser, answerCall, leaveCall, settled, deviceState, deviceBusy, deviceError, toggleDevice } = useContext(LiveCallContext);
  const location = useLocation();
  // Home passes a call ID typed in "Have a call ID?" so the participant field is prefilled.
  const [id, setId] = useState(() => typeof location.state?.callId === "string" ? location.state.callId.slice(0, 100) : "");
  const muted=deviceState.audio;
  const cameraOff=deviceState.video;
  const [playingStream, setPlayingStream] = useState(null);
  // Layout preferences are local to this view and reset between calls.
  const [selfPinned, setSelfPinned] = useState(false);
  const [remotePinned, setRemotePinned] = useState(true);
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const drawerId = useId();
  const transcriptButton = useRef(null);
  const stageLayout = useRef(null);
  const dock = useRef(null);
  const topBar = useRef(null);
  const consentBox = useRef(null);
  const hadCall = useRef(false);
  const keptLines = useRef(false);
  const appliedInitial = useRef(false);
  const appliedCaptions = useRef(false);
  const isIncoming = call.isReceivedCall && !callAccepted;
  const isBusy = Boolean(callAccepted || dialing || isIncoming);
  const ready = Boolean(stream && me && !deviceBusy.audio && !deviceBusy.video);
  const targetId = id.trim();
  const remotePlaying = Boolean(remoteStream && playingStream === remoteStream);
  const captions = callAccepted && captionCapability?.available === true ? captionCapability : null;
  const publicCaptions=usePublicMeetingCaptions(publicCaptionRuntime,{
    connected:callAccepted&&peerConnected,callId:callClock?.callId,
    track:stream?.getAudioTracks?.()[0],muted,
  });
  const segments = captions?.enabled && Array.isArray(captions.segments) ? captions.segments : [];
  const latest = segments.at(-1);
  const showTranscript = Boolean((captions||publicCaptions) && transcriptOpen);
  const stageLayoutMode = !remotePlaying ? "waiting" : selfPinned && remotePinned ? "both-pinned" : selfPinned ? "self-pinned" : remotePinned ? "remote-pinned" : "gallery";
  // "Not now" only hides this request; nothing is captioned either way until this person turns captions on.
  const [declined, setDeclined] = useState(false);
  const peerAsked = Boolean(publicCaptions?.scope?.peerOptedIn && !publicCaptions.scope.optedIn);
  useEffect(() => { if (!peerAsked) setDeclined(false); }, [peerAsked]);
  const askedByPeer = peerAsked && !declined;
  const consentRequested = Boolean(captions?.consentRequested || askedByPeer);
  const hasCaptions = Boolean(captions||publicCaptions);
  // Speaking rings come from the real audio of each stream, never from guesses.
  const selfSpeaking = useSpeaking(stream, Boolean(stream) && !muted);
  const remoteSpeaking = useSpeaking(remoteStream, remotePlaying);
  // True only when both people have agreed. An opt-in on one side is shown as waiting, not as on.
  const captionsAgreed = Boolean(publicCaptions?.eligible || (captions?.enabled && !captions.consentRequested));
  const captionsWaiting = !captionsAgreed && Boolean(publicCaptions?.scope?.optedIn);
  useEffect(() => { if (callAccepted) hadCall.current = true; }, [callAccepted]);
  // Remembered across the hang-up: the scope resets when the call ends, but the lines were already agreed.
  useEffect(() => { if (publicCaptions?.scope?.bothKeepApproved) keptLines.current = true; });
  const roomEnded = Boolean(roomId) && ["unavailable", "busy", "closed", "expired", "replaced"].includes(room.status);
  useEffect(() => { if (roomEnded) onRoomEnd?.(room); }, [roomEnded, room, onRoomEnd]);
  // True once a call ended while the other person stayed; cleared when they leave the page.
  const [stayedAfterCall, setStayedAfterCall] = useState(false);
  useLayoutEffect(() => { if (callEnded) setStayedAfterCall(true); }, [callEnded]);
  useLayoutEffect(() => { if (!room?.peerPresent) setStayedAfterCall(false); }, [room?.peerPresent]);
  const roomCopy = roomId ? roomStatusCopy({ ...room, afterCall: stayedAfterCall }) : "";
  const roomIsHost = room?.role === "host";
  useLayoutEffect(() => {
    const layout = stageLayout.current;
    const nodes = [dock.current, consentBox.current, topBar.current].filter(Boolean);
    if (!layout) return undefined;
    const sync = () => {
      layout.style.setProperty("--vm-dock-height", `${dock.current?.offsetHeight ?? 0}px`);
      layout.style.setProperty("--vm-top-height", `${topBar.current?.offsetHeight ?? 0}px`);
      layout.style.setProperty("--vm-consent-height", `${consentBox.current?.offsetHeight ?? 0}px`);
    };
    sync();
    if (typeof ResizeObserver !== "function") return undefined;
    const observer = new ResizeObserver(sync);
    nodes.forEach(node => observer.observe(node));
    return () => observer.disconnect();
  }, [consentRequested, hasCaptions, isBusy]);
  useEffect(() => {
    if (!callAccepted) { setSelfPinned(false); setRemotePinned(true); setTranscriptOpen(false); }
  }, [callAccepted]);
  // Choices made in the lobby are applied once, through the same controls the dock uses.
  useEffect(() => {
    if (appliedInitial.current || !ready) return;
    appliedInitial.current = true;
    if (join?.micOff) void toggleDevice("audio");
    if (join?.camOff) void toggleDevice("video");
  });
  // The lobby only records this person's own choice. Agreement from the other person is still
  // required before anything is captioned, and that rule lives in the captions runtime.
  // Applied at most once per lobby submission, so a later withdrawal is never undone.
  useEffect(() => {
    if (!join?.captions || appliedCaptions.current) return;
    if (publicCaptions?.scope) {
      if (publicCaptions.busy) return;
      appliedCaptions.current = true;
      if (!publicCaptions.scope.optedIn) void publicCaptions.consent(true);
    } else if (!publicCaptions && captions && !captions.consentRequested) {
      appliedCaptions.current = true;
      if (!captions.enabled) captions.onToggle?.();
    }
  });
  // Ends an answered call as a deliberate hang-up and waits for the server to confirm it before the
  // connection closes, so the lines both people agreed to keep are saved.
  async function leaveStage(review) {
    if (isBusy) leaveCall();
    const pending = settled();
    if (pending) await pending;
    if (review === true) leave(hadCall.current, keptLines.current);
    else stop();
  }
  function closeTranscript() {
    setTranscriptOpen(false);
    transcriptButton.current?.focus();
  }
  async function copyId() {
    try { await navigator.clipboard.writeText(roomId ? roomLink : me); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { /* the ID or link stays selectable */ }
  }
  const failureMessage = connectionError === "expired" ? "The call time limit was reached. The call ended." :
    connectionError === "no-answer" ? "No answer. You can call again." :
    connectionError === "no-media" ? "The call was answered, but audio and video didn’t connect. You can try again." :
    connectionError === "dropped" ? "The call dropped. You can call again." :
    "Couldn’t connect the call. You can try again.";
  const state = mediaError ? "Can’t access the camera or microphone." : connectionError ? failureMessage :
    peerConnected && remotePlaying ? "Call connected." :
    callAccepted ? "Call answered. Waiting for the other participant’s media." :
    answering ? "Answering call. Connecting audio and video…" :
    dialing ? "Calling. Waiting for an answer." : isIncoming ? "Incoming call." :
    !stream ? "Waiting for camera and microphone access." : !me ? "Connecting to the call server." :
    roomId && room.status === "joining" ? "Joining the call link." :
    roomId && room.status === "left" && !isBusy ? roomCopy :
    callEnded ? (roomId && roomIsHost ? "Call ended." : "Call ended. You can call again.") :
    roomId && ["waiting", "here"].includes(room.status) && !isBusy ? roomCopy : "Ready to call.";
  const loadingCall = !mediaError && !connectionError && !remotePlaying &&
    Boolean(callAccepted || answering || dialing || (!isIncoming && (!stream || !me)));
  // Still getting the camera or the call server: the wait takes the stage and the call ID panel follows.
  const settingUp = loadingCall && !callAccepted && !answering && !dialing;
  const hangUpLabel = answering ? "Cancel answer" : isIncoming ? "Decline" : dialing ? "Cancel call" : "Hang up";
  return <>
    <div ref={stageLayout} className={"ad-stage vm-open-stage" + (isBusy ? " vm-open-stage--busy" : "") + (settingUp ? " vm-open-stage--setup" : "") + (showTranscript ? " vm-open-stage--transcript" : "") + (leaving ? " ad-stage--leaving" : "")}>
      <div className="ad-stage-main">
        <h1 className="ad-sr" ref={headingRef} tabIndex={-1}>Live call</h1>
        <section className="sr-live-room" aria-label="Video stage">
          <div className="vm-live-stage">
            <div className={"sr-live-canvas" + (loadingCall ? " vm-live-canvas--connecting" : "")} data-layout={stageLayoutMode} data-remote-ready={remotePlaying ? "yes" : "no"}>
              {callAccepted && <LiveVideo media={remoteStream} variant="remote" camOff={remoteCameraOff} speaking={remoteSpeaking} label="Other participant’s video" caption={remotePlaying ? (stageLayoutMode === "self-pinned" ? "Participant" : "Other participant") : "Waiting for participant video"} pinned={remotePinned} onTogglePin={remotePlaying ? () => { setRemotePinned(!remotePinned); setSelfPinned(false); } : undefined} onPlaying={() => { if (remoteStream) { setPlayingStream(remoteStream); markRemoteVideoPlaying(remoteStream); } }} />}
              {!remotePlaying && !loadingCall && isBusy && <div className="sr-live-holding">
                <p className="sr-live-holding-title">{callAccepted ? "Waiting for the first frame" : isIncoming ? (roomId ? "Someone wants to join" : "Someone is calling") : "Calling participant"}</p>
                <p>{callAccepted ? "Their video will appear here." : isIncoming ? (roomId ? "Admit them below when you’re ready." : "Answer below when you’re ready.") : "You’ll see them here when they answer."}</p>
              </div>}
              <LiveVideo media={stream} muted variant="self" speaking={selfSpeaking} camOff={cameraOff} label="Your camera" caption={cameraOff ? "You · Camera off" : "You"} pinned={selfPinned} onTogglePin={remotePlaying ? () => { setSelfPinned(!selfPinned); setRemotePinned(false); } : undefined} />
              {publicCaptions?.draftCaption ? <div className="vm-stage-caption" aria-live="off"><strong>You - unconfirmed</strong><p>{publicCaptions.draftCaption}</p></div>
                : latest && <div className="vm-stage-caption"><strong>{latest.speaker}</strong><p>{latest.text}</p></div>}
            </div>
            <p role="status" className={loadingCall ? "sr-live-status vm-live-connecting" : "sr-live-status ad-stage-status"}>
              {loadingCall ? <><span className="vm-pulse" aria-hidden="true"><i /><i /><i /></span><LoadingMark /><strong>{state}</strong><small>Call controls are below.</small></> : state}
            </p>
          </div>
        </section>

        <div ref={topBar} className="ad-stage-top">
          <div className="ad-stage-top-group">
            <button type="button" className="ad-chip ad-chip-btn" onClick={() => void leaveStage(false)}><Icon name="back" />{remotePlaying ? "Leave call" : "Stop live setup"}</button>
            {roomId ? <button type="button" className="ad-chip ad-chip-btn" onClick={copyId}><Icon name="copy" />{copied ? "Copied" : "Copy link"}</button>
              : me && <span className="ad-chip"><Icon name="user" />Call ID <span className="ad-mono">{me}</span></span>}
          </div>
          <div className="ad-stage-top-group ad-stage-top-group--end">
            {callClock ? <CallTimeRemaining key={callClock.callId} expiresAt={callClock.expiresAt} shared />
              : Number.isSafeInteger(leaseExpiresAt) && <CallTimeRemaining key="setup" expiresAt={leaseExpiresAt} />}
            {captionsAgreed && <span className="ad-chip ad-chip--ok"><Icon name="shield" />Captions on, both agreed</span>}
            {captionsWaiting && <span className="ad-chip"><Icon name="cc" />Captions: waiting for the other person</span>}
          </div>
        </div>

        {(mediaError || deviceError || publicCaptions?.phase==="preparing") && <div className="ad-stage-notes">
          {mediaError && <p className="ad-note ad-note--stage">Check browser permissions, stop your setup, and start again when ready.</p>}
          {deviceError && <p className="ad-note ad-note--stage" role="status">{deviceError}</p>}
          {publicCaptions?.phase==="preparing" && <p className="sr-live-status ad-note ad-note--stage" role="status">Starting captions...</p>}
        </div>}

        {roomId && <section hidden={isBusy || settingUp} className="ad-connect" aria-label="Call link">
          <h2>Call link</h2>
          <p className="ad-small" data-room-status={room.status}>{roomCopy || "Share the call link with the one person you want to talk to."}</p>
          <div className="ad-connect-row">
            <input className="ad-field ad-mono" readOnly value={roomLink} aria-label="Call link" autoComplete="off" onFocus={e => e.currentTarget.select()} />
            <button type="button" className="ad-btn ad-btn--sm" onClick={copyId}><Icon name="copy" />{copied ? "Copied" : "Copy link"}</button>
          </div>
          {!roomIsHost && room.peerPresent && <button type="button" className="ad-btn ad-btn--pri ad-btn--sm" disabled={!ready} onClick={() => callUser()}>Ask to join again</button>}
          {callEnded && hadCall.current && <p className="ad-small">When you leave, your meeting history opens. Saved recaps appear there.</p>}
        </section>}
        {!roomId && <section hidden={isBusy || settingUp} className="ad-connect" aria-label="Connect with another participant">
          <h2>Connect with another participant</h2>
          <div className="ad-connect-id">
            <label className="ad-label" htmlFor="sr-my-call-id">My call ID</label>
            <div className="ad-connect-row">
              <input id="sr-my-call-id" className="ad-field ad-mono" readOnly value={me} autoComplete="off" onFocus={e => e.currentTarget.select()} />
              <button type="button" className="ad-btn ad-btn--sm" disabled={!me} onClick={copyId}><Icon name="copy" />{copied ? "Copied" : "Copy"}</button>
            </div>
            <p className="ad-small">Share your call ID with the person you want to reach.</p>
          </div>
          <form className="ad-connect-form" onSubmit={e => {
            e.preventDefault();
            if (ready && !isBusy && targetId && targetId !== me) callUser(targetId);
          }}>
            <label className="ad-label" htmlFor="sr-target-call-id">Participant call ID</label>
            <div className="ad-connect-row">
              <input id="sr-target-call-id" className="ad-field ad-mono" value={id} onChange={e => setId(e.target.value)} maxLength={100} autoComplete="off" spellCheck={false} />
              <button className="ad-btn ad-btn--pri" disabled={!ready || isBusy || !targetId || targetId === me}>Call participant</button>
            </div>
          </form>
          {callEnded && hadCall.current && <p className="ad-small">When you leave, your meeting history opens. Saved recaps appear there.</p>}
        </section>}

        {consentRequested && <section ref={consentBox} className="vm-stage-consent" aria-label="Caption consent">
          <div><strong>The other participant asked to turn on captions</strong><p>Captions start after both people agree.</p></div>
          <div><button type="button" className="ad-btn ad-btn--pri ad-btn--sm" disabled={askedByPeer && publicCaptions.busy}
            onClick={askedByPeer ? () => void publicCaptions.consent(true) : captions.onAllow}>Allow captions</button><button type="button" className="ad-btn ad-btn--sm" onClick={askedByPeer ? () => setDeclined(true) : captions.onDecline}>Not now</button></div>
        </section>}
        {publicCaptions && (publicCaptions.error || publicCaptions.notice || (publicCaptions.scope.optedIn && !publicCaptions.eligible)) &&
          <p className="vm-stage-feedback" role="status">{publicCaptions.error || publicCaptions.notice || "Waiting for the other participant to allow captions."}</p>}

        <div ref={dock} className="ad-dock ad-stage-dock vm-stage-bar" role="group" aria-label="Live call controls">
          <button type="button" className="ad-ctl" aria-pressed={muted} aria-label={muted ? "Unmute mic" : "Mute mic"} disabled={!stream||deviceBusy.audio} onClick={() => void toggleDevice("audio")}><Icon name="mic" off={muted} /><span>Mic</span></button>
          <button type="button" className="ad-ctl" aria-pressed={cameraOff} aria-label={cameraOff ? "Turn on camera" : "Turn off camera"} disabled={!stream||deviceBusy.video} onClick={() => void toggleDevice("video")}><Icon name="cam" off={cameraOff} /><span>Camera</span></button>
          {publicCaptions && <>
            <button type="button" className="ad-ctl ad-ctl--soft" aria-pressed={publicCaptions.scope.optedIn} aria-label={publicCaptions.scope.optedIn?"Turn off captions":"Captions"}
              disabled={publicCaptions.busy} onClick={()=>void publicCaptions.consent(!publicCaptions.scope.optedIn)}>
              <Icon name="cc" /><span>Captions</span>
            </button>
            {publicCaptions.phase==="failed" && publicCaptions.eligible && <button type="button" className="ad-ctl ad-ctl--text" onClick={publicCaptions.retry}>Retry captions</button>}
          </>}
          {!publicCaptions && captions && <button type="button" className="ad-ctl ad-ctl--soft" aria-pressed={Boolean(captions.enabled)} aria-label={captions.enabled ? "Captions on" : "Captions"} onClick={captions.onToggle}><Icon name="cc" /><span>Captions</span></button>}
          {(captions||publicCaptions) && <button ref={transcriptButton} type="button" className="ad-ctl" aria-expanded={showTranscript} aria-controls={showTranscript ? drawerId : undefined} aria-label="Transcript" onClick={() => setTranscriptOpen(!showTranscript)}><Icon name="list" /><span>Transcript</span></button>}
          {isIncoming && <button type="button" className="ad-ctl ad-ctl--pri" disabled={!ready || answering} onClick={answerCall}>{roomId ? (answering ? "Admitting…" : "Admit") : (answering ? "Answering…" : "Answer call")}</button>}
          {isBusy
            ? <button type="button" className="ad-ctl ad-ctl--leave" onClick={leaveCall}><Icon name="end" /><span>{hangUpLabel}</span></button>
            : <button type="button" className="ad-ctl ad-ctl--leave" onClick={() => void leaveStage(true)}><Icon name="end" /><span>Leave</span></button>}
        </div>
      </div>
      {showTranscript && (publicCaptions ? <PublicMeetingTranscript key={publicCaptions.scope.roomId} review={publicCaptions} id={drawerId} close={closeTranscript} /> : <TranscriptDrawer id={drawerId} segments={segments} close={closeTranscript} />)}
    </div>
  </>;
}

export default function ScreeningLiveCall({ signalingUrl, prepareRelay, localRelayConfig, getSocketTicket, captionCapability, publicCaptionRuntime, callLinks = false }) {
  const [setup, setSetup] = useState(null);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState("");
  const [choice, setChoice] = useState(null);
  const [leaving, setLeaving] = useState(false);
  const pending=useRef(null);
  const leaveTimer=useRef(null);
  const heading = useRef(null);
  const location = useLocation();
  const navigate = useNavigate();
  const lights = useLights();
  const lightsOut = Boolean(setup) && !leaving;
  const devices = useMemo(() => choice ? { audioId: choice.audioId, videoId: choice.videoId } : undefined, [choice]);
  const callId = typeof location.state?.callId === "string" ? location.state.callId.slice(0, 100) : "";
  // A server-created call link: /screening/live?call=<id>. Without it the old socket-ID path is unchanged.
  // Ignored where the deployment has no call links: joining a room there would only fail.
  const roomParam = callLinks ? new URLSearchParams(location.search).get("call") : null;
  const roomId = isCallId(roomParam) ? roomParam : "";
  const roomRequested = roomParam !== null;
  const [roomOutcome, setRoomOutcome] = useState(null);
  const stateExpiry = Number.isSafeInteger(location.state?.expiresAt) ? location.state.expiresAt : null;
  const roomLink = roomId ? callLink(window.location.origin, base, roomId) : "";
  const onRoomEnd = useCallback(room => { setSetup(null); setRoomOutcome({ status: room.status, role: room.role, peerName: room.peerName, expiresAt: room.expiresAt }); }, []);
  function cancelPending(){
    const job=pending.current;
    pending.current=null;
    if(job){job.abort.abort();clearTimeout(job.timer);}
  }
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    return () => { cancelPending(); clearTimeout(leaveTimer.current); };
  }, []);
  // Lights go down when the call stage opens and come back up when it closes.
  useEffect(() => { lights.set(lightsOut); }, [lights, lightsOut]);
  useEffect(() => () => lights.set(false), [lights]);
  useEffect(() => {
    if (setup) heading.current?.focus({ preventScroll: true });
  }, [setup]);
  useEffect(()=>{
    if (!setup?.expiresAt) return undefined;
    const expire=setTimeout(()=>{
      setSetup(null);
      setError("Your setup time expired. Start again to check availability.");
    },Math.max(0,setup.expiresAt-Date.now()));
    return ()=>clearTimeout(expire);
  },[setup]);
  async function start(picked){
    if (pending.current || setup) return;
    setError("");
    setRoomOutcome(null);
    setChoice(picked ?? null);
    if (!prepareRelay) {setSetup(localRelayConfig ? { relayConfig: localRelayConfig } : {});return;}
    const job={abort:new AbortController(),timer:null};
    pending.current=job;
    setPreparing(true);
    const fail=message=>{
      if(pending.current!==job)return;
      cancelPending();
      setPreparing(false);
      setError(message);
    };
    job.timer=setTimeout(()=>fail("The call relay did not respond. Try again."),12000);
    try{
      const cfg=await prepareRelay(job.abort.signal);
      if(pending.current!==job)return;
      clearTimeout(job.timer);
      job.timer=setTimeout(()=>{
        if(pending.current!==job)return;
        cancelPending();
        setPreparing(false);
        if(cfg.expiresAt<=Date.now())setError("This call setup expired. Try again.");
        else setSetup(cfg);
      },Math.max(0,cfg.readyAt-Date.now()));
    } catch (e){
      if(e?.code==="pilot_at_capacity")fail("The two pilot seats are in use. Try again later.");
      else if(e?.code==="sign_in_required")fail("Sign in again before starting a call.");
      else fail("Live calls aren’t available right now. Try again later.");
    }
  }
  // Leaving after a real call plays "Lights up" first, then opens meeting history, where saved recaps live.
  function leave(reviewAfter, keptLines = false) {
    if (!reviewAfter) { setSetup(null); return; }
    const instant = typeof window.matchMedia !== "function" || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setLeaving(true);
    leaveTimer.current = setTimeout(() => { setSetup(null); setLeaving(false); navigate(base + "/meetings", keptLines ? { state: { keptLines: true } } : undefined); }, instant ? 0 : 520);
  }
  if (!validSignalingOrigin(signalingUrl)) return null;
  const captionsAvailable = captionCapability?.available === true || Boolean(publicCaptionRuntime && (getSocketTicket || roomRequested));
  if (setup) return <LiveCallProvider signalingUrl={signalingUrl} relayConfig={setup.relayConfig} getSocketTicket={getSocketTicket} leaseExpiresAt={setup.expiresAt} devices={devices} room={roomId}>
    <CallControls stop={() => setSetup(null)} leaseExpiresAt={setup.expiresAt} captionCapability={captionCapability} publicCaptionRuntime={getSocketTicket || roomId ? publicCaptionRuntime : undefined}
      join={choice} headingRef={heading} leaving={leaving} leave={leave} roomLink={roomLink} onRoomEnd={onRoomEnd} />
  </LiveCallProvider>;
  // Before joining there is no connection, so the lobby never claims anyone is present. It shows the link, and
  // why the last attempt ended (link unavailable, another tab, closed or expired).
  const lobbyRoom = roomRequested ? roomId
    ? { id: roomId, link: roomLink, expiresAt: roomOutcome?.expiresAt ?? stateExpiry, role: location.state?.role === "host" ? "host" : roomOutcome?.role, status: roomOutcome?.status ?? "idle", peerName: roomOutcome?.peerName ?? "" }
    : { id: "", link: "", expiresAt: null, status: "unavailable" } : null;
  return <Lobby headingRef={heading} callId={callId} room={lobbyRoom} captionsAvailable={captionsAvailable} preparing={preparing} error={error}
    lead={roomRequested ? "You’re joining a one-to-one call. Audio and video aren’t recorded." : publicCaptionRuntime?"Share a call ID to talk one-to-one. Audio and video aren’t recorded.":"Share a call ID to talk one-to-one. This call isn’t recorded."}
    onJoin={start} onCancel={()=>{cancelPending();setPreparing(false);}} />;
}
