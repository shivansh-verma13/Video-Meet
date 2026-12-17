import { useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { observeVideoFrame } from "./observeVideoFrame";
import { base } from "../screening/fixtures";
import { LoadingMark } from "../screening/LoadingStatus.jsx";
import { validSignalingOrigin } from "./live-config";
import PrivateTranscriptReview from "./PrivateTranscriptReview";
import { LiveCallContext, LiveCallProvider } from "./LiveCallProvider";

function LiveVideo({ media, muted = false, label, caption, onPlaying, variant, camOff = false }) {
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
  return <>
    <figure className={`sr-live-feed sr-live-feed--${variant}`}><video ref={video} autoPlay playsInline muted={muted} aria-label={label} />
    {camOff && <span className="sr-live-camera-off" aria-hidden="true">Camera off</span>}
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

function CallControls({ stop, leaseExpiresAt, transcriptReview }) {
  const { call, callClock, dialing, answering, peerConnected, connectionError, callAccepted, callEnded, me, stream, mediaError, remoteStream, markRemoteVideoPlaying, callUser, answerCall, leaveCall } = useContext(LiveCallContext);
  const [id, setId] = useState("");
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [playingStream, setPlayingStream] = useState(null);
  const isIncoming = call.isReceivedCall && !callAccepted;
  const isBusy = Boolean(callAccepted || dialing || isIncoming);
  const ready = Boolean(stream && me);
  const targetId = id.trim();
  const remotePlaying = Boolean(remoteStream && playingStream === remoteStream);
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
    <div className="sr-grid sr-call sr-live-grid">
      <section className="sr-live-room" aria-label="Video stage">
        <div className="vm-live-stage">
          <div className={"sr-live-canvas" + (loadingCall ? " vm-live-canvas--connecting" : "")} data-remote-ready={remotePlaying ? "yes" : "no"}>
            {callAccepted && <LiveVideo media={remoteStream} variant="remote" label="Other participant’s video" caption={remotePlaying ? "Other participant" : "Waiting for participant video"} onPlaying={() => { if (remoteStream) { setPlayingStream(remoteStream); markRemoteVideoPlaying(remoteStream); } }} />}
            {!remotePlaying && !loadingCall && <div className="sr-live-holding">
              <p className="sr-kicker">VideoMeet</p>
              <p className="sr-live-holding-title">{callAccepted ? "Waiting for the first frame" : isIncoming ? "Someone is calling" : dialing ? "Calling participant" : "Your live stage"}</p>
              <p>{callAccepted ? "Their video will appear here." : isIncoming ? "Answer below when you’re ready." : dialing ? "You’ll see them here when they answer." : "Place a call when you’re ready."}</p>
            </div>}
            <LiveVideo media={stream} muted variant="self" camOff={cameraOff} label="Your camera" caption={cameraOff ? "You · Camera off" : "You"} />
          </div>
          <p role="status" className={loadingCall ? "sr-live-status vm-live-connecting" : "sr-live-status"}>
            {loadingCall ? <><LoadingMark /><strong>{state}</strong><small>Call controls are below.</small></> : state}
          </p>
        </div>
        {callClock ? <CallTimeRemaining key={callClock.callId} expiresAt={callClock.expiresAt} shared />
          : Number.isSafeInteger(leaseExpiresAt) && <CallTimeRemaining key="setup" expiresAt={leaseExpiresAt} />}
        {mediaError && <p>Check browser permissions, stop your setup, and start again when ready.</p>}
        <div className="sr-controls sr-toolbar sr-live-toolbar" role="group" aria-label="Live call controls">
          <button type="button" className="sr-button sr-secondary" aria-pressed={muted} disabled={!stream} onClick={() => toggle("audio", muted, setMuted)}>{muted ? "Unmute microphone" : "Mute microphone"}</button>
          <button type="button" className="sr-button sr-secondary" aria-pressed={cameraOff} disabled={!stream} onClick={() => toggle("video", cameraOff, setCameraOff)}>{cameraOff ? "Turn on camera" : "Turn off camera"}</button>
          {isIncoming && <button type="button" className="sr-button" disabled={!ready || answering} onClick={answerCall}>{answering ? "Answering…" : "Answer call"}</button>}
          {isBusy && <button type="button" className="sr-button sr-leave" onClick={leaveCall}>{answering ? "Cancel answer" : isIncoming ? "Decline" : dialing ? "Cancel call" : "Hang up"}</button>}
        </div>
      </section>
      <section className="sr-card sr-live-connect" aria-label="Connect with another participant">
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
    {transcriptReview && <PrivateTranscriptReview transport={transcriptReview} track={stream?.getAudioTracks()?.[0]}
      inCall={callAccepted&&peerConnected} connected={!!me} muted={muted} />}
    <button type="button" className="sr-button sr-secondary" onClick={stop}>Stop live setup</button>
  </>;
}

export default function ScreeningLiveCall({ signalingUrl, prepareRelay, getSocketTicket, transcriptReview }) {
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
    if (!prepareRelay) {setSetup(transcriptReview?{relayConfig:{iceServers:[]}}:{});return;}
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
    <header className="sr-heading"><p className="sr-kicker">{prepareRelay ? "VideoMeet / Limited calling pilot" : "VideoMeet / Private call"}</p><h1 ref={heading} tabIndex={-1}>Live call</h1><p>Share a call ID to talk one-to-one. This call isn’t recorded.</p></header>
    {setup ? <LiveCallProvider signalingUrl={signalingUrl} relayConfig={setup.relayConfig} getSocketTicket={getSocketTicket} leaseExpiresAt={setup.expiresAt}>
      <CallControls stop={() => setSetup(null)} leaseExpiresAt={setup.expiresAt} transcriptReview={transcriptReview} />
    </LiveCallProvider>
      : <><p className="sr-live-status" role="status">{preparing ? "Preparing the call relay. Your camera and microphone are still off." : "Your camera and microphone are off until you start setup."}</p>
        {prepareRelay && !preparing && !error && <p>After setup, you’ll see how much time is available before you call or answer.</p>}
        {error && <p role="alert">{error}</p>}
        {preparing ? <button type="button" className="sr-button sr-secondary" onClick={()=>{cancelPending();setPreparing(false);}}>Cancel setup</button>
          : <button type="button" className="sr-button" onClick={start}>Start camera and microphone</button>}</>}
    <p className="sr-auth-sample"><Link to={base + "/room"}>Open the fictional sample instead</Link></p>
  </>;
}
