import { useCallback, useEffect, useRef, useState } from "react";

// Lobby-only camera and microphone preview. It never feeds the call: the lobby releases it
// before the call acquires its own tracks, so the call logic keeps a single owner for capture.
const DENIED = ["NotAllowedError", "PermissionDeniedError", "SecurityError"];
const MISSING = ["NotFoundError", "DevicesNotFoundError", "OverconstrainedError"];

export function classifyMediaError(error) {
  if (DENIED.includes(error?.name)) return "denied";
  if (MISSING.includes(error?.name)) return "missing";
  return "busy";
}

async function listDevices() {
  try {
    const all = (await navigator.mediaDevices?.enumerateDevices?.()) ?? [];
    return { audio: all.filter(d => d.kind === "audioinput"), video: all.filter(d => d.kind === "videoinput") };
  } catch {
    return { audio: [], video: [] };
  }
}

const idle = { status: "idle", stream: null, error: null, devices: { audio: [], video: [] }, audioId: "", videoId: "", audioOnly: false };

// status: idle | requesting | ready | denied | missing | busy
export function useMediaPreview() {
  const [state, setState] = useState(idle);
  const run = useRef(0);
  const current = useRef(null);
  const release = useCallback(() => {
    current.current?.getTracks().forEach(track => track.stop());
    current.current = null;
  }, []);

  // pick: { audioId, videoId, mic, cam }. mic/cam false leaves that device untouched (not acquired).
  const start = useCallback(async (pick = {}) => {
    const { audioId = "", videoId = "", mic = true, cam = true } = pick;
    const token = ++run.current;
    release();
    if (!navigator.mediaDevices?.getUserMedia) {
      setState({ ...idle, status: "missing", error: "unsupported" });
      return;
    }
    if (!mic && !cam) {
      setState(prev => ({ ...prev, status: "ready", stream: null, error: null, audioOnly: false }));
      return;
    }
    setState(prev => ({ ...prev, status: "requesting", stream: null, error: null }));
    const ask = (withAudio, withVideo, useIds) => navigator.mediaDevices.getUserMedia({
      audio: withAudio ? (useIds && audioId ? { deviceId: { exact: audioId } } : true) : false,
      video: withVideo ? (useIds && videoId ? { deviceId: { exact: videoId } } : true) : false,
    });
    let stream = null;
    let audioOnly = false;
    let failure = null;
    try {
      stream = await ask(mic, cam, true);
    } catch (first) {
      failure = first;
      // A remembered device may have been unplugged: retry once with the defaults.
      if (first?.name === "OverconstrainedError" && (audioId || videoId)) {
        try { stream = await ask(mic, cam, false); failure = null; } catch (second) { failure = second; }
      }
      // No camera: an audio-only preview still lets the person check their microphone.
      if (!stream && cam && mic && MISSING.includes(failure?.name)) {
        try { stream = await ask(true, false, false); audioOnly = true; failure = null; } catch { /* keep the first failure */ }
      }
    }
    if (token !== run.current) { stream?.getTracks().forEach(track => track.stop()); return; }
    if (!stream) {
      setState(prev => ({ ...prev, status: classifyMediaError(failure), error: failure?.name ?? "error", stream: null }));
      return;
    }
    current.current = stream;
    const devices = await listDevices();
    if (token !== run.current) { stream.getTracks().forEach(track => track.stop()); if (current.current === stream) current.current = null; return; }
    const settled = track => track?.getSettings?.().deviceId ?? "";
    setState({
      status: "ready", stream, error: null, devices, audioOnly,
      audioId: settled(stream.getAudioTracks()[0]) || audioId,
      videoId: settled(stream.getVideoTracks()[0]) || videoId,
    });
  }, [release]);

  const stop = useCallback(() => {
    run.current++;
    release();
    setState(prev => ({ ...prev, status: "idle", stream: null, error: null }));
  }, [release]);

  useEffect(() => () => { run.current++; release(); }, [release]);

  useEffect(() => {
    const target = navigator.mediaDevices;
    if (!target?.addEventListener || state.status !== "ready") return undefined;
    const refresh = async () => { const devices = await listDevices(); setState(prev => prev.status === "ready" ? { ...prev, devices } : prev); };
    target.addEventListener("devicechange", refresh);
    return () => target.removeEventListener("devicechange", refresh);
  }, [state.status]);

  return { ...state, start, stop };
}
