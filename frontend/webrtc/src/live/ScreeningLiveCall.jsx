import {usePublicMeetingCaptions} from "./usePublicMeetingCaptions.js";
import {PublicMeetingTranscript} from "./PublicMeetingTranscript.jsx";
import { useId, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { observeVideoFrame } from "./observeVideoFrame";
import { base } from "../screening/fixtures";
import { LoadingMark } from "../screening/LoadingStatus.jsx";
import { validSignalingOrigin } from "./live-config";
import { LiveCallContext, LiveCallProvider } from "./LiveCallProvider";
import "./open-stage.css";

const controlPaths = {
  mic: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM6 11v1a6 6 0 0 0 12 0v-1M12 18v3m-3 0h6",
  camera: "M3 6h12a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1Zm13 4 6-3v10l-6-3",
  captions: "M3 5h18v14H3zM10 9H8l-1 1v4l1 1h2m7-6h-2l-1 1v4l1 1h2",
  pin: "m15 3 6 6-2 2-2-1-4 4v3l-1 1-6-6 1-1h3l4-4-1-2zM9 15l-5 5",
  transcript: "M5 3h14v18H5zM8 8h8m-8 4h8m-8 4h5",
  leave: "M3 12c4-5 14-5 18 0v4l-5 1v-3a11 11 0 0 0-8 0v3l-5-1z",
};
function ControlIcon({ kind, off }) {
  return <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={controlPaths[kind]} />{off && <path d="m3 3 18 18" />}
  </svg>;
}

// Presentation-only adapter. The caller supplies an authorized, call-scoped
// capability. This component never starts recognition or captures/transmits audio.
function TranscriptDrawer({ id, segments, close }) {
  return <aside className="vm-stage-transcript" id={id} aria-label="Transcript">
    <div className="vm-stage-drawer-heading"><h2>Transcript</h2><button className="sr-button sr-secondary" type="button" onClick={close} aria-label="Close transcript">×</button></div>
    <p>Not saved</p>
    {segments.length ? <ol>{segments.map(line => <li key={line.id}>
      <strong>{line.speaker}</strong>{line.time && <span>{line.time}</span>}
      <p>{line.text}</p>
    </li>)}</ol> : <p>Captions will appear here after both people agree and someone speaks.</p>}
  </aside>;
}

function LiveVideo({ media, muted = false, label, caption, onPlaying, variant, camOff = false, pinned = false, onTogglePin }) {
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
    <figure className={`sr-live-feed sr-live-feed--${variant}`} data-pinned={onTogglePin ? pinned : undefined}><video ref={video} autoPlay playsInline muted={muted} aria-label={label} />
    {camOff && <span className="sr-live-camera-off" role="img" aria-label="Your camera is off"><span className="vm-camera-avatar" aria-hidden="true"><svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0Z"/></svg></span><small>Camera off</small></span>}
    {onTogglePin && <button type="button" className="sr-button sr-secondary vm-stage-pin" aria-label={pinLabel} title={pinLabel} aria-pressed={pinned} onClick={onTogglePin}><ControlIcon kind="pin" /></button>}
    <figcaption className="sr-live-feed-label">{caption}</figcaption>
    {playBlocked && !muted && <button type="button" className="sr-button sr-live-play" onClick={retry}>Play participant audio and video</button>}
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
    <p role="timer" aria-live="off">{label}: <strong>{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</strong></p>
    {shared && <div role="status" aria-live="polite" aria-atomic="true">{warn ? "This call ends in a minute or less." : ""}</div>}
  </div>;
}

function CallControls({ stop, leaseExpiresAt, captionCapability, publicCaptionRuntime }) {
  const { call, callClock, dialing, answering, peerConnected, connectionError, callAccepted, callEnded, me, stream, mediaError, remoteStream, markRemoteVideoPlaying, callUser, answerCall, leaveCall } = useContext(LiveCallContext);
  const [id, setId] = useState("");
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [playingStream, setPlayingStream] = useState(null);
  // Layout preferences are local to this view and reset between calls.
  const [selfPinned, setSelfPinned] = useState(false);
  const [remotePinned, setRemotePinned] = useState(true);
  const [transcriptOpen, setTranscriptOpen] = useState(false);
  const drawerId = useId();
  const transcriptButton = useRef(null);
  const stageLayout = useRef(null);
  const dock = useRef(null);
  const consentBox = useRef(null);
  const isIncoming = call.isReceivedCall && !callAccepted;
  const isBusy = Boolean(callAccepted || dialing || isIncoming);
  const ready = Boolean(stream && me);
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
  const consentRequested = Boolean(captions?.consentRequested);
  const hasCaptions = Boolean(captions||publicCaptions);
  useLayoutEffect(() => {
    const layout = stageLayout.current;
    const nodes = [dock.current, consentBox.current].filter(Boolean);
    if (!layout) return undefined;
    const sync = () => {
      layout.style.setProperty("--vm-dock-height", `${dock.current?.offsetHeight ?? 0}px`);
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
  function closeTranscript() {
    setTranscriptOpen(false);
    transcriptButton.current?.focus();
  }
  const failureMessage = connectionError === "expired" ? "The call time limit was reached. The call ended." :
    connectionError === "no-answer" ? "No answer. You can call again." :
    connectionError === "no-media" ? "The call was answered, but audio and video didn’t connect. You can try again." :
    "Couldn’t connect the call. You can try again.";
  const state = mediaError ? "Can’t access the camera or microphone." : connectionError ? failureMessage :
    peerConnected && remotePlaying ? "Call connected." :
    callAccepted ? "Call answered. Waiting for the other participant’s media." :
    answering ? "Answering call. Connecting audio and video…" :
    dialing ? "Calling. Waiting for an answer." : isIncoming ? "Incoming call." :
    !stream ? "Waiting for camera and microphone access." : !me ? "Connecting to the call server." :
    callEnded ? "Call ended. You can call again." : "Ready to call.";
  const loadingCall = !mediaError && !connectionError && !remotePlaying &&
    Boolean(callAccepted || answering || dialing || (!isIncoming && (!stream || !me)));
  function toggle(kind, disabled, setDisabled) {
    const tracks = kind === "audio" ? stream?.getAudioTracks() : stream?.getVideoTracks();
    if (!tracks?.length) return;
    tracks.forEach(track => { track.enabled = disabled; });
    setDisabled(!disabled);
  }
  return <>
    <div ref={stageLayout} className={"sr-live-grid vm-open-stage" + (isBusy ? " vm-open-stage--busy" : "") + (showTranscript ? " vm-open-stage--transcript" : "")}>
      <section className="sr-live-room" aria-label="Video stage">
        <div className="vm-live-stage">
          <div className={"sr-live-canvas" + (loadingCall ? " vm-live-canvas--connecting" : "")} data-layout={stageLayoutMode} data-remote-ready={remotePlaying ? "yes" : "no"}>
            {callAccepted && <LiveVideo media={remoteStream} variant="remote" label="Other participant’s video" caption={remotePlaying ? (stageLayoutMode === "self-pinned" ? "Participant" : "Other participant") : "Waiting for participant video"} pinned={remotePinned} onTogglePin={remotePlaying ? () => { setRemotePinned(!remotePinned); setSelfPinned(false); } : undefined} onPlaying={() => { if (remoteStream) { setPlayingStream(remoteStream); markRemoteVideoPlaying(remoteStream); } }} />}
            {!remotePlaying && !loadingCall && <div className="sr-live-holding">
              <p className="sr-kicker">VideoMeet</p>
              <p className="sr-live-holding-title">{callAccepted ? "Waiting for the first frame" : isIncoming ? "Someone is calling" : dialing ? "Calling participant" : "Your live stage"}</p>
              <p>{callAccepted ? "Their video will appear here." : isIncoming ? "Answer below when you’re ready." : dialing ? "You’ll see them here when they answer." : "Place a call when you’re ready."}</p>
            </div>}
            <LiveVideo media={stream} muted variant="self" camOff={cameraOff} label="Your camera" caption={cameraOff ? "You · Camera off" : "You"} pinned={selfPinned} onTogglePin={remotePlaying ? () => { setSelfPinned(!selfPinned); setRemotePinned(false); } : undefined} />
            {publicCaptions?.draftCaption ? <div className="vm-stage-caption" aria-live="off"><strong>You - unconfirmed</strong><p>{publicCaptions.draftCaption}</p></div>
              : latest && <div className="vm-stage-caption"><strong>{latest.speaker}</strong><p>{latest.text}</p></div>}
          </div>
          <p role="status" className={loadingCall ? "sr-live-status vm-live-connecting" : "sr-live-status"}>
            {loadingCall ? <><LoadingMark /><strong>{state}</strong><small>Call controls are below.</small></> : state}
          </p>
        </div>
        {callClock ? <CallTimeRemaining key={callClock.callId} expiresAt={callClock.expiresAt} shared />
          : Number.isSafeInteger(leaseExpiresAt) && <CallTimeRemaining key="setup" expiresAt={leaseExpiresAt} />}
        {mediaError && <p>Check browser permissions, stop your setup, and start again when ready.</p>}
        {publicCaptions?.phase==="preparing" && <p className="sr-live-status" role="status">Starting captions...</p>}
      </section>
      {showTranscript && (publicCaptions ? <PublicMeetingTranscript key={publicCaptions.scope.roomId} review={publicCaptions} id={drawerId} close={closeTranscript} /> : <TranscriptDrawer id={drawerId} segments={segments} close={closeTranscript} />)}
      <div ref={dock} className="vm-stage-bar">
        {consentRequested && <section ref={consentBox} className="vm-stage-consent" aria-label="Caption consent">
          <div><strong>The other participant asked to turn on captions</strong><p>Captions start after both people agree.</p></div>
          <div><button type="button" className="sr-button vm-stage-primary" onClick={captions.onAllow}>Allow captions</button><button type="button" className="sr-button sr-secondary" onClick={captions.onDecline}>Not now</button></div>
        </section>}
        {publicCaptions && (publicCaptions.error || (publicCaptions.scope.optedIn && !publicCaptions.eligible)) &&
          <p className="vm-stage-feedback" role="status">{publicCaptions.error || "Waiting for the other participant to allow captions."}</p>}
      <div className="sr-controls sr-toolbar sr-live-toolbar vm-stage-dock" role="group" aria-label="Live call controls">
        <button type="button" className="sr-button sr-secondary" aria-pressed={muted} disabled={!stream} onClick={() => toggle("audio", muted, setMuted)}><ControlIcon kind="mic" off={muted} />{muted ? "Unmute microphone" : "Mute microphone"}</button>
        <button type="button" className="sr-button sr-secondary" aria-pressed={cameraOff} disabled={!stream} onClick={() => toggle("video", cameraOff, setCameraOff)}><ControlIcon kind="camera" off={cameraOff} />{cameraOff ? "Turn on camera" : "Turn off camera"}</button>
        {publicCaptions && <>
          <button type="button" className="sr-button sr-secondary" aria-pressed={publicCaptions.scope.optedIn}
            disabled={publicCaptions.busy} onClick={()=>void publicCaptions.consent(!publicCaptions.scope.optedIn)}>
            <ControlIcon kind="captions" />{publicCaptions.scope.optedIn?"Turn off captions":"Captions"}
          </button>
          {publicCaptions.phase==="failed" && publicCaptions.eligible && <button type="button" className="sr-button sr-secondary" onClick={publicCaptions.retry}>Retry captions</button>}
        </>}
        {!publicCaptions && captions && <button type="button" className="sr-button sr-secondary" aria-pressed={Boolean(captions.enabled)} onClick={captions.onToggle}><ControlIcon kind="captions" />{captions.enabled ? "Captions on" : "Captions"}</button>}
        {(captions||publicCaptions) && <button ref={transcriptButton} type="button" className="sr-button sr-secondary" aria-expanded={showTranscript} aria-controls={showTranscript ? drawerId : undefined} onClick={() => setTranscriptOpen(!showTranscript)}><ControlIcon kind="transcript" />Transcript</button>}
        {isIncoming && <button type="button" className="sr-button vm-stage-primary" disabled={!ready || answering} onClick={answerCall}>{answering ? "Answering…" : "Answer call"}</button>}
        {isBusy && <button type="button" className="sr-button sr-leave" onClick={leaveCall}><ControlIcon kind="leave" />{answering ? "Cancel answer" : isIncoming ? "Decline" : dialing ? "Cancel call" : "Hang up"}</button>}
      </div>
      </div>
      <section hidden={isBusy} className="sr-card sr-live-connect" aria-label="Connect with another participant">
        <h2>Connect with another participant</h2>
        <label htmlFor="sr-my-call-id">My call ID</label>
        <input id="sr-my-call-id" readOnly value={me} autoComplete="off" onFocus={e => e.currentTarget.select()} />
        <p>Share your call ID with the person you want to reach.</p>
        <form className="sr-auth-form" onSubmit={e => {
          e.preventDefault();
          if (ready && !isBusy && targetId && targetId !== me) callUser(targetId);
        }}>
          <label htmlFor="sr-target-call-id">Participant call ID</label>
          <input id="sr-target-call-id" value={id} onChange={e => setId(e.target.value)} maxLength={100} autoComplete="off" />
          <button className="sr-button" disabled={!ready || isBusy || !targetId || targetId === me}>Call participant</button>
        </form>
      </section>
    </div>
    <button type="button" className="sr-button sr-secondary" onClick={stop}>Stop live setup</button>
  </>;
}

export default function ScreeningLiveCall({ signalingUrl, prepareRelay, getSocketTicket, captionCapability, publicCaptionRuntime }) {
  const [setup, setSetup] = useState(null);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState("");
  const pending=useRef(null);
  const heading = useRef(null);
  function cancelPending(){
    const job=pending.current;
    pending.current=null;
    if(job){job.abort.abort();clearTimeout(job.timer);}
  }
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    return cancelPending;
  }, []);
  useEffect(()=>{
    if (!setup?.expiresAt) return undefined;
    const expire=setTimeout(()=>{
      setSetup(null);
      setError("Your setup time expired. Start again to check availability.");
    },Math.max(0,setup.expiresAt-Date.now()));
    return ()=>clearTimeout(expire);
  },[setup]);
  async function start(){
    if (pending.current || setup) return;
    setError("");
    if (!prepareRelay) {setSetup({});return;}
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
  if (!validSignalingOrigin(signalingUrl)) return null;
  return <>
    <header className="sr-heading"><p className="sr-kicker">{prepareRelay ? "VideoMeet / Limited calling pilot" : "VideoMeet / Private call"}</p><h1 ref={heading} tabIndex={-1}>Live call</h1><p>{publicCaptionRuntime?"Share a call ID to talk one-to-one. Audio and video aren’t recorded.":"Share a call ID to talk one-to-one. This call isn’t recorded."}</p></header>
    {setup ? <LiveCallProvider signalingUrl={signalingUrl} relayConfig={setup.relayConfig} getSocketTicket={getSocketTicket} leaseExpiresAt={setup.expiresAt}>
      <CallControls stop={() => setSetup(null)} leaseExpiresAt={setup.expiresAt} captionCapability={captionCapability} publicCaptionRuntime={getSocketTicket ? publicCaptionRuntime : undefined} />
    </LiveCallProvider>
      : <><p className="sr-live-status" role="status">{preparing ? "Preparing the call relay. Your camera and microphone are still off." : "Your camera and microphone are off until you start setup."}</p>
        {prepareRelay && !preparing && !error && <p>After setup, you’ll see how much time is available before you call or answer.</p>}
        {error && <p role="alert">{error}</p>}
        {preparing ? <button type="button" className="sr-button sr-secondary" onClick={()=>{cancelPending();setPreparing(false);}}>Cancel setup</button>
          : <button type="button" className="sr-button" onClick={start}>Start camera and microphone</button>}</>}
    <p className="sr-auth-sample"><Link to={base + "/room"}>Open the fictional sample instead</Link></p>
  </>;
}

