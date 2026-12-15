// Playback events can precede the first presented picture. Gate readiness on
// a decoded frame when available, with a conservative fallback for older UAs.
export function observeVideoFrame(video, stream, onFrame) {
  let disposed = false;
  let frameId = null;
  const ready = () => {
    if (disposed || video.srcObject !== stream || video.videoWidth <= 0 || video.videoHeight <= 0) return false;
    const tracks = stream.getVideoTracks?.();
    if (tracks && !tracks.some(track => track.readyState === "live" && !track.muted)) return false;
    disposed = true;
    onFrame();
    return true;
  };
  const nativeFrame = () => {
    if (!ready() && !disposed) frameId = video.requestVideoFrameCallback(nativeFrame);
  };
  const fallback = () => {
    if (!video.paused && video.readyState >= 2 && video.currentTime > 0) ready();
  };
  if (typeof video.requestVideoFrameCallback === "function") {
    frameId = video.requestVideoFrameCallback(nativeFrame);
  } else {
    video.addEventListener("timeupdate", fallback);
    video.addEventListener("playing", fallback);
  }
  return () => {
    disposed = true;
    if (frameId !== null) video.cancelVideoFrameCallback?.(frameId);
    video.removeEventListener("timeupdate", fallback);
    video.removeEventListener("playing", fallback);
  };
}
