import {createLocalSpeechCapture} from "./localSpeechCapture.mjs";

const id = v => typeof v === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(v);
const maxLeaseMs = 5000;
const same = (a,b) => a?.roomId === b?.roomId && a?.epoch === b?.epoch;

// Review only. The signed-in call server must issue and revalidate these
// short consent leases; the controller never authorizes enrollment itself.
// Only text from the selected local outbound track can be submitted.
export function createConsentBoundSpeech({
  enabled = false, Recognition, readConsent, publishText, onStatus = () => {},
  now = Date.now, schedule = setTimeout, unschedule = clearTimeout,
} = {}) {
  if (enabled !== true || typeof readConsent !== "function" || typeof publishText !== "function") return null;
  let active = null, preparing = null, version = 0;
  const allowed = (lease, ctx) => lease?.granted === true && lease?.allParticipants === true &&
    same(lease,ctx) && Number.isSafeInteger(lease.expiresAt) &&
    lease.expiresAt > now() && lease.expiresAt <= now() + maxLeaseMs;
  const current = ctx => active === ctx && !ctx.controller.signal.aborted &&
    ctx.track.enabled === true && !ctx.track.muted && ctx.track.readyState === "live";
  function stop(reason = "stopped") {
    version++;
    const prior = active;
    active = null;
    preparing = null;
    capture.cancel();
    if (!prior) return;
    prior.track.removeEventListener?.("ended",prior.trackLost);
    prior.track.removeEventListener?.("mute",prior.trackLost);
    prior.controller.abort();
    unschedule(prior.timer);
    unschedule(prior.renew);
    onStatus(reason);
  }
  function setDeadline(ctx, lease) {
    unschedule(ctx.timer);
    unschedule(ctx.renew);
    ctx.lease = lease;
    ctx.timer = schedule(() => { if (active === ctx) stop("consent_expired"); },
      Math.max(0,lease.expiresAt - now()));
    const remaining = lease.expiresAt - now();
    // Keep silence from ending a healthy session, without extending the old
    // lease when a consent check times out. Very short leases just expire.
    if (remaining > 1500) ctx.renew = schedule(() => {
      if (active === ctx && !current(ctx)) stop("consent_or_track_changed");
      else if (active === ctx) void refresh(ctx);
    }, remaining - 1000);
  }
  // Serialize refreshes so late replies cannot replace newer consent state.
  async function refresh(ctx) {
    if (!current(ctx)) return false;
    if (!ctx.pending) {
      ctx.pending = (async () => {
        try {
          const lease = await readConsent({roomId:ctx.roomId,epoch:ctx.epoch,signal:ctx.controller.signal});
          if (!current(ctx) || !allowed(lease,ctx)) {
            if (active === ctx) stop("consent_unavailable");
            return false;
          }
          setDeadline(ctx,lease);
          return true;
        } catch {
          if (active === ctx) stop("consent_unavailable");
          return false;
        } finally { ctx.pending = null; }
      })();
    }
    return ctx.pending;
  }
  const capture = createLocalSpeechCapture({
    Recognition,
    isGranted: epoch => active?.epoch === epoch && !active.controller.signal.aborted && allowed(active.lease,active),
    async onSegment(segment) {
      const ctx = active;
      if (!ctx || segment.epoch !== ctx.epoch || !allowed(ctx.lease,ctx)) return;
      if (!await refresh(ctx) || !current(ctx) || !allowed(ctx.lease,ctx)) return;
      const accepted = await publishText({
        roomId:ctx.roomId, epoch:ctx.epoch, streamId:segment.streamId,
        ordinal:segment.ordinal, text:segment.text, signal:ctx.controller.signal,
      });
      if (accepted !== true && current(ctx)) stop("ingest_failed");
    },
    onStatus: reason => stop(reason),
  });
  return {
    async start({roomId,epoch,track,lang="en-US"} = {}) {
      stop("replaced");
      if (!id(roomId) || !id(epoch) || track?.kind !== "audio" ||
          track.enabled !== true || track.muted || track.readyState !== "live") return false;
      const ticket = version;
      preparing = {roomId,epoch,track};
      const readiness=await capture.inspect(lang);
      if (readiness!=="local_speech_ready") {
        if (version === ticket) { preparing = null; onStatus(readiness); }
        return false;
      }
      if (version !== ticket) return false;
      preparing = null;
      const ctx = {roomId,epoch,track,controller:new AbortController()};
      ctx.trackLost = () => { if (active === ctx) stop("consent_or_track_changed"); };
      active = ctx;
      track.addEventListener?.("ended",ctx.trackLost,{once:true});
      track.addEventListener?.("mute",ctx.trackLost,{once:true});
      if (!await refresh(ctx) || !current(ctx)) {
        if (active === ctx) stop("consent_unavailable");
        return false;
      }
      if (!capture.start({epoch,track,lang})) {
        stop("local_speech_unavailable");
        return false;
      }
      onStatus("listening_locally");
      return true;
    },
    // Call on server-confirmed consent updates, room changes, mic toggle,
    // track replacement, hangup, sign-out, and page teardown.
    update({roomId,epoch,track,granted} = {}) {
      if (active && (!same(active,{roomId,epoch}) || active.track !== track ||
          granted !== true || !current(active))) stop("consent_or_track_changed");
      else if (preparing && (granted !== true || !same(preparing,{roomId,epoch}) || preparing.track !== track)) stop();
    },
    installPack: lang=>capture.installPack(lang),
    stop,
  };
}
