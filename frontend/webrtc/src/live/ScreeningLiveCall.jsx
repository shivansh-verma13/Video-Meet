import { useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { observeVideoFrame } from "./observeVideoFrame";
import { base } from "../screening/fixtures";
import { validSignalingOrigin } from "./live-config";
import { preparePublicRelay } from "./preparePublicRelay";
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

function CallControls({ stop }) {
  const { call, dialing, answering, peerConnected, connectionError, callAccepted, callEnded, me, stream, mediaError, remoteStream, markRemoteVideoPlaying, callUser, answerCall, leaveCall } = useContext(LiveCallContext);
  const [id, setId] = useState("");
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [playingStream, setPlayingStream] = useState(null);
  const isIncoming = call.isReceivedCall && !callAccepted;
  const isBusy = Boolean(callAccepted || dialing || isIncoming);
  const ready = Boolean(stream && me);
  const targetId = id.trim();
  const remotePlaying = Boolean(remoteStream && playingStream === remoteStream);
  const failureMessage = connectionError === "no-answer" ? "No answer. You can call again." :
    connectionError === "no-media" ? "The call was answered, but audio and video didn’t connect. You can try again." :
    "Couldn’t connect the call. You can try again.";
  const state = mediaError ? "Can’t access the camera or microphone." : connectionError ? failureMessage :
    peerConnected && remotePlaying ? "Call connected." :
    callAccepted ? "Call answered. Waiting for the other participant’s media." :
    answering ? "Answering call. Connecting audio and video…" :
    dialing ? "Calling. Waiting for an answer." : isIncoming ? "Incoming call." :
    !stream ? "Waiting for camera and microphone access." : !me ? "Connecting to the call server." :
    callEnded ? "Call ended. You can call again." : "Ready to call.";
  function toggle(kind, disabled, setDisabled) {
    const tracks = kind === "audio" ? stream?.getAudioTracks() : stream?.getVideoTracks();
    if (!tracks?.length) return;
    tracks.forEach(track => { track.enabled = disabled; });
    setDisabled(!disabled);
  }
  return <>
    <p role="status" className="sr-live-status">{state}</p>
    {mediaError && <p>Check browser permissions, stop your setup, and start again when ready.</p>}
    <div className="sr-grid sr-call sr-live-grid">
      <section className="sr-live-room" aria-label="Video stage">
        <div className="sr-live-canvas" data-remote-ready={remotePlaying ? "yes" : "no"}>
          {callAccepted && <LiveVideo media={remoteStream} variant="remote" label="Other participant’s video" caption={remotePlaying ? "Other participant" : "Waiting for participant video"} onPlaying={() => { if (remoteStream) { setPlayingStream(remoteStream); markRemoteVideoPlaying(remoteStream); } }} />}
          {!remotePlaying && <div className="sr-live-holding">
            <p className="sr-kicker">VideoMeet</p>
            <p className="sr-live-holding-title">{callAccepted ? "Waiting for the first frame" : isIncoming ? "Someone is calling" : dialing ? "Calling participant" : "Your live stage"}</p>
            <p>{callAccepted ? "Their video will appear here." : isIncoming ? "Answer below when you’re ready." : dialing ? "You’ll see them here when they answer." : "Place a call when you’re ready."}</p>
          </div>}
          <LiveVideo media={stream} muted variant="self" camOff={cameraOff} label="Your camera" caption={cameraOff ? "You · Camera off" : "You"} />
        </div>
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
    <button type="button" className="sr-button sr-secondary" onClick={stop}>Stop live setup</button>
  </>;
}

export default function ScreeningLiveCall({ signalingUrl, relayMode, workspaceAvailable }) {
  const metered = relayMode === "public-pilot" || relayMode === "invite-beta";
  const [lease, setLease] = useState(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const request = useRef(null);
  const heading = useRef(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    return () => { request.current?.abort(); request.current = null; };
  }, []);
  useEffect(() => {
    if (!metered || !lease) return;
    const start = setTimeout(() => { if (Date.now() < lease.expiresAt) setReady(true); }, Math.max(0, lease.readyAt - Date.now()));
    const stop = setTimeout(() => {
      setReady(false); setLease(null); setFailure("Live setup expired. Start again when you’re ready.");
    }, Math.max(0, lease.expiresAt - Date.now()));
    return () => { clearTimeout(start); clearTimeout(stop); };
  }, [lease, metered]);
  function stop() {
    request.current?.abort(); request.current = null;
    setReady(false); setBusy(false); setLease(null); setFailure("");
  }
  async function start() {
    if (request.current || lease || ready) return;
    setFailure("");
    if (!metered) { setReady(true); return; }
    const controller = new AbortController();
    request.current = controller; setBusy(true);
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const next = await preparePublicRelay(fetch, controller.signal, {allowDirectFallback: relayMode === "public-pilot"});
      if (!controller.signal.aborted && request.current === controller) setLease(next);
    } catch (error) {
      if (request.current === controller) setFailure(
        ["pilot_at_capacity", "pilot_data_limit", "wait_for_relay_refresh"].includes(error?.message)
          ? "The limited call pilot is full or has reached its allowance. Try again later."
          : "Live setup is unavailable. You can still open the sample."
      );
    } finally {
      clearTimeout(timeout);
      if (request.current === controller) { request.current = null; setBusy(false); }
    }
  }
  if (!validSignalingOrigin(signalingUrl)) return null;
  const active = ready && (!metered || (lease && Date.now() < lease.expiresAt));
  return <>
    <header className="sr-heading"><p className="sr-kicker">VideoMeet / {relayMode === "public-pilot" ? "Limited pilot" : "Private call"}</p><h1 ref={heading} tabIndex={-1}>Live call</h1><p>Share a call ID to talk one-to-one. This call isn’t recorded.</p>{relayMode === "public-pilot" && <p>Calls connect directly when possible and can use a relay if needed. Start live setup only when you’re ready to use your camera and microphone.</p>}</header>
    {active ? <LiveCallProvider signalingUrl={signalingUrl} rtcConfig={lease?.rtc}><CallControls stop={stop} /></LiveCallProvider>
      : <><p className="sr-live-status" role="status">{failure || (lease ? "Waiting for the call connection. Your camera and microphone are still off." : busy ? "Checking call availability. Your camera and microphone are still off." : "Your camera and microphone are off until you start setup.")}</p>
        {busy || lease ? <button type="button" className="sr-button sr-secondary" onClick={stop}>Cancel live setup</button>
          : <button type="button" className="sr-button" onClick={start}>{metered ? "Start live setup" : "Start camera and microphone"}</button>}</>}
    <p className="sr-auth-sample">{workspaceAvailable && <><Link to={base + "/my-workspace"}>Back to my workspace</Link>{" · "}</>}<Link to={base + "/room"}>Open the fictional sample instead</Link></p>
  </>;
}
