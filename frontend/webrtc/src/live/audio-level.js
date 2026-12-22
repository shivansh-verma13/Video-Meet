import { useEffect, useState } from "react";

// Reads the loudness of a MediaStream with an AudioContext analyser. The source is never
// connected to the speakers, so this cannot cause echo, and nothing is recorded or sent.
// Returns a stop function. If the browser has no AudioContext (or the stream has no audio)
// it does nothing and the caller simply never receives levels.
export function monitorLevel(stream, onLevel) {
  const Context = typeof window !== "undefined" ? window.AudioContext || window.webkitAudioContext : undefined;
  if (!Context || typeof stream?.getAudioTracks !== "function" || stream.getAudioTracks().length === 0) return () => {};
  let context = null;
  let source = null;
  let frame = 0;
  let stopped = false;
  const stop = () => {
    stopped = true;
    if (frame) cancelAnimationFrame(frame);
    try { source?.disconnect(); } catch { /* already disconnected */ }
    try { context?.close(); } catch { /* already closed */ }
  };
  try {
    context = new Context();
    const analyser = context.createAnalyser();
    analyser.fftSize = 512;
    source = context.createMediaStreamSource(stream);
    source.connect(analyser);
    if (context.state === "suspended") context.resume?.().catch(() => {});
    const samples = new Uint8Array(analyser.fftSize);
    const tick = () => {
      if (stopped) return;
      analyser.getByteTimeDomainData(samples);
      let sum = 0;
      for (let i = 0; i < samples.length; i++) {
        const centred = (samples[i] - 128) / 128;
        sum += centred * centred;
      }
      onLevel(Math.min(1, Math.sqrt(sum / samples.length) * 4));
      frame = requestAnimationFrame(tick);
    };
    tick();
  } catch {
    stop();
    return () => {};
  }
  return stop;
}

const ON_LEVEL = 0.12;
const ON_AFTER_MS = 150;
const OFF_AFTER_MS = 700;

// True while the stream's audio is clearly active. Hysteresis keeps the ring from flickering.
export function useSpeaking(stream, enabled) {
  const [speaking, setSpeaking] = useState(false);
  useEffect(() => {
    if (!enabled || !stream) { setSpeaking(false); return undefined; }
    let on = false;
    let loudSince = 0;
    let quietSince = 0;
    const stop = monitorLevel(stream, level => {
      const now = performance.now();
      if (level > ON_LEVEL) {
        quietSince = 0;
        if (!loudSince) loudSince = now;
        if (!on && now - loudSince > ON_AFTER_MS) { on = true; setSpeaking(true); }
      } else {
        loudSince = 0;
        if (on) {
          if (!quietSince) quietSince = now;
          if (now - quietSince > OFF_AFTER_MS) { on = false; setSpeaking(false); }
        }
      }
    });
    return () => { stop(); setSpeaking(false); };
  }, [stream, enabled]);
  return speaking;
}
