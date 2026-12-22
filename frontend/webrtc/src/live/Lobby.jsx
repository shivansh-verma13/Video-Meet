import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { base } from "../screening/fixtures.js";
import "../screening/loading-states.css";
import { Icon } from "../shell/Icon.jsx";
import { monitorLevel } from "./audio-level.js";
import { formatUntil, roomStatusCopy } from "./call-rooms-client.js";
import { useMediaPreview } from "./useMediaPreview.js";

const BAR_WEIGHTS = [0.55, 0.85, 1, 0.8, 0.5];

// Live loudness of the preview microphone. Bars are written straight to the DOM so a
// 60 fps meter never re-renders React.
function MicMeter({ stream, on }) {
  const bars = useRef([]);
  useEffect(() => {
    const flat = () => bars.current.forEach(bar => bar && (bar.style.transform = "scaleY(.16)"));
    flat();
    if (!on || !stream) return undefined;
    const stop = monitorLevel(stream, level => {
      bars.current.forEach((bar, i) => { if (bar) bar.style.transform = "scaleY(" + Math.max(0.16, Math.min(1, level * BAR_WEIGHTS[i] * 1.6)).toFixed(2) + ")"; });
    });
    return () => { stop(); flat(); };
  }, [stream, on]);
  return <span className="ad-meter">
    <span>Mic level</span>
    <span className="ad-bars" aria-hidden="true">{BAR_WEIGHTS.map((_, i) => <i key={i} ref={node => { bars.current[i] = node; }} />)}</span>
  </span>;
}

function DeviceSelect({ id, label, kind, devices, value, enabled, onChange }) {
  const options = devices.length ? devices : [{ deviceId: "", label: "Default" }];
  return <div>
    <label className="ad-label" htmlFor={id}>{label}</label>
    <span className="ad-select-wrap">
      <select id={id} className="ad-field ad-select" disabled={!enabled} value={enabled ? value : ""} onChange={e => onChange(e.target.value)}>
        {options.map((device, index) => <option key={device.deviceId || index} value={device.deviceId}>{device.label || kind + " " + (index + 1)}</option>)}
      </select>
      <Icon name="chevron" />
    </span>
  </div>;
}

function Placeholder({ status, error, onStart }) {
  const copy = {
    idle: ["Camera preview is off", "Turn it on to check how you look and sound. Nothing is sent or saved.", "Turn on preview"],
    denied: ["Camera and microphone are blocked", "Allow access for this site in your browser’s address bar or site settings, then try again.", "Try again"],
    missing: [error === "unsupported" ? "This browser can’t use a camera here" : "No camera or microphone found", error === "unsupported" ? "Open VideoMeet in a current browser over a secure connection." : "Plug one in, or check that it is enabled in your system settings, then try again.", "Try again"],
    busy: ["Couldn’t start the camera or microphone", "Another app may be using it. Close that app, then try again.", "Try again"],
  }[status];
  if (status === "requesting") return <div className="ad-lobby-state" role="status"><span className="vm-pulse" aria-hidden="true"><i /><i /><i /></span><strong>Waiting for your browser’s permission…</strong></div>;
  if (!copy) return null;
  const blocked = status !== "idle";
  return <div className="ad-lobby-state">
    <span className="ad-lobby-state-icon"><Icon name={blocked ? "alert" : "cam"} off={!blocked} /></span>
    <strong>{copy[0]}</strong>
    <p>{copy[1]}</p>
    <button type="button" className="ad-btn ad-btn--sm" onClick={onStart}>{copy[2]}</button>
  </div>;
}

export default function Lobby({ headingRef, lead, callId, room, captionsAvailable, preparing, error, onJoin, onCancel }) {
  const preview = useMediaPreview();
  const [mic, setMic] = useState(true);
  const [cam, setCam] = useState(true);
  const [captions, setCaptions] = useState(false);
  const [copied, setCopied] = useState(false);
  const video = useRef(null);
  const ids = { mic: useId(), cam: useId(), switchName: useId(), switchHelp: useId() };
  const live = preview.status === "ready";
  const blocked = ["denied", "missing", "busy"].includes(preview.status);
  const hasVideo = Boolean(preview.stream?.getVideoTracks().length);
  const noCamera = live && preview.audioOnly;
  const pick = (over = {}) => ({ audioId: preview.audioId, videoId: preview.videoId, mic, cam, ...over });

  useEffect(() => {
    const node = video.current;
    if (!node) return undefined;
    node.srcObject = hasVideo ? preview.stream : null;
    return () => { node.srcObject = null; };
  }, [hasVideo, preview.stream]);
  useEffect(() => { if (!copied) return undefined; const t = setTimeout(() => setCopied(false), 1600); return () => clearTimeout(t); }, [copied]);

  const toggle = (kind) => {
    const next = kind === "mic" ? !mic : !cam;
    (kind === "mic" ? setMic : setCam)(next);
    if (live) preview.start(pick({ [kind]: next }));
  };
  const join = () => {
    preview.stop();
    onJoin({ audioId: mic ? preview.audioId : "", videoId: cam ? preview.videoId : "", micOff: !mic, camOff: !cam, captions: captionsAvailable && captions });
  };
  const copy = async () => {
    try { await navigator.clipboard.writeText(room?.link || callId); setCopied(true); } catch { /* clipboard unavailable: the ID or link stays selectable */ }
  };
  const joinLabel = preparing ? "Preparing…" : preview.stream ? "Join now" : "Start camera and microphone";
  const joinBlocked = blocked || noCamera;
  // A ?call= value that is not a valid link ID can never be joined, so joining would only start the wrong kind of call.
  const badLink = Boolean(room) && !room.id;
  const roomCopy = room ? roomStatusCopy(room) : "";
  const roomProblem = ["unavailable", "busy", "closed", "expired", "replaced"].includes(room?.status);
  const roomUntil = formatUntil(room?.expiresAt);
  const note = preparing ? "Preparing the call relay. Your camera and microphone are still off."
    : live && preview.stream ? "Preview only. Nothing is sent until you join."
    : "Your camera and microphone are off until you start setup.";

  return <div className="ad-lobby">
    <div className="ad-lobby-video" data-state={live && hasVideo ? "live" : "off"}>
      <video ref={video} autoPlay playsInline muted aria-label="Your camera preview" />
      {!(live && hasVideo) && <div className="ad-lobby-fill">
        {live && noCamera ? <div className="ad-lobby-state"><span className="ad-lobby-state-icon"><Icon name="alert" /></span><strong>No camera found</strong>
          <p>Your microphone works. VideoMeet needs a camera to join, so plug one in and try again.</p>
          <button type="button" className="ad-btn ad-btn--sm" onClick={() => preview.start(pick())}>Try again</button></div>
          : live ? <div className="ad-lobby-state"><span className="ad-lobby-state-icon"><Icon name="cam" off /></span><strong>Camera is off</strong></div>
          : <Placeholder status={preview.status} error={preview.error} onStart={() => preview.start(pick())} />}
      </div>}
      {live && <MicMeter stream={preview.stream} on={mic} />}
      <span className="ad-lobby-name">You</span>
      <div className="ad-dock ad-lobby-dock" role="group" aria-label="Preview controls">
        <button type="button" className="ad-ctl" aria-pressed={!mic} aria-label="Join with mic off" onClick={() => toggle("mic")}>
          <Icon name="mic" off={!mic} /><span>Mic</span>
        </button>
        <button type="button" className="ad-ctl" aria-pressed={!cam} aria-label="Join with camera off" onClick={() => toggle("cam")}>
          <Icon name="cam" off={!cam} /><span>Camera</span>
        </button>
      </div>
    </div>

    <section className="ad-glass ad-lobby-panel" aria-label="Join settings">
      <div>
        <h1 ref={headingRef} tabIndex={-1}>Live call</h1>
        <p className="ad-muted ad-lobby-lead">{lead}</p>
      </div>
      {room ? <>
        {room.id && <div className="ad-callid">
          <span className="ad-small">Call link</span>
          <span className="ad-mono ad-callid-value">{room.link}</span>
          <button type="button" className="ad-btn ad-btn--sm" onClick={copy}><Icon name="copy" />{copied ? "Copied" : "Copy link"}</button>
          <span className="ad-small ad-callid-note">{roomUntil ? "Works until " + roomUntil + ". " : ""}Share it with the one person you want to talk to.</span>
        </div>}
        {roomCopy && (roomProblem ? <p className="ad-alert" role="alert">{roomCopy}</p> : <p className="ad-small" role="status">{roomCopy}</p>)}
      </> : <div className="ad-callid">
        <span className="ad-small">Call ID</span>
        {callId ? <>
          <span className="ad-mono ad-callid-value">{callId}</span>
          <button type="button" className="ad-btn ad-btn--sm" onClick={copy}><Icon name="copy" />{copied ? "Copied" : "Copy ID"}</button>
        </> : <span className="ad-muted">Your call ID appears once you start your camera and microphone.</span>}
      </div>}
      <DeviceSelect id={ids.mic} label="Microphone" kind="Microphone" devices={preview.devices.audio} value={preview.audioId} enabled={live && mic && preview.devices.audio.length > 0}
        onChange={audioId => preview.start(pick({ audioId }))} />
      <DeviceSelect id={ids.cam} label="Camera" kind="Camera" devices={preview.devices.video} value={preview.videoId} enabled={live && cam && preview.devices.video.length > 0}
        onChange={videoId => preview.start(pick({ videoId }))} />
      {preview.status === "idle" && <p className="ad-small">Turn on the preview to choose a microphone or camera.</p>}
      {captionsAvailable && <button type="button" role="switch" aria-checked={captions} aria-labelledby={ids.switchName} aria-describedby={ids.switchHelp}
        className="ad-switch" onClick={() => setCaptions(!captions)}>
        <span className="ad-switch-trk" aria-hidden="true" />
        <span><b id={ids.switchName}>Live captions</b>
          <span id={ids.switchHelp} className="ad-muted">{captions ? "You agree. Captions start only once the other person agrees too." : "Off. Nobody is captioned unless you turn this on, and the other person must agree too."}</span></span>
      </button>}
      <p className="ad-small" role="status">{note}</p>
      {error && <p className="ad-alert" role="alert">{error}</p>}
      {joinBlocked && <p className="ad-small">{noCamera ? "Joining needs a camera as well as a microphone." : "You can still try joining. Your browser may ask for access again."}</p>}
      {preparing
        ? <button type="button" className="ad-btn ad-btn--lg" onClick={onCancel}>Cancel setup</button>
        : <button type="button" className="ad-btn ad-btn--pri ad-btn--lg" disabled={noCamera || badLink} onClick={join}>{joinLabel}</button>}
      <p className="ad-small"><Link to={base + "/room"}>Open the fictional sample instead</Link></p>
    </section>
  </div>;
}
