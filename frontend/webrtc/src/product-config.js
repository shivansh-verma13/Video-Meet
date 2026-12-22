import {createPublicMeetingAIClient} from "./live/public-meeting-ai-client.mjs";
import {createPublicMeetingHistoryClient} from "./screening/public-meeting-history-client.mjs";
import {createPublicCaptionCapture} from "./live/public-caption-capture.mjs";
import {createPublicCallClient} from "./live/public-call-client.js";
import { validSignalingOrigin } from "./live/live-config.js";
import { createVideoMeetAuth } from "./screening/videoMeetAuth.js";
import { createCallRoom } from "./live/call-rooms-client.js";
import { createRecapClient } from "./shell/recap-client.mjs";

// Product mode must be explicitly advertised by this deployment, never inferred from a URL or sample state.
export const NETLIFY_ACCOUNT_ORIGIN = "https://videomeeet.netlify.app";

export async function loadVideoMeetConfig({ offline = false, origin, fetchImpl, signal, requireNetlifyAuth = false, allowPublicCalling = false } = {}) {
  const unavailable = () => {
    if (requireNetlifyAuth) throw new Error("VIDEOMEET_ACCOUNTS_UNAVAILABLE");
    return {};
  };
  if (offline || !validSignalingOrigin(origin) || typeof fetchImpl !== "function" ||
      (requireNetlifyAuth && origin !== NETLIFY_ACCOUNT_ORIGIN)) return unavailable();
  try {
    const response = await fetchImpl("/videomeet/config", {
      credentials: "same-origin", cache: "no-store", redirect: "error", signal,
      headers: { Accept: "application/json" },
    });
    if (signal?.aborted || !response.ok || !/^application\/json(?:\s*;|$)/i.test(response.headers.get("content-type") ?? "")) return unavailable();
    const config = await response.json();
    const netlifyPilot = requireNetlifyAuth && config?.callMode==="public-pilot" &&
      config.relayMode==="public-pilot" && config.signalingTransport==="websocket-ticket" &&
      config.signalingOrigin==="https://videomeet-portfolio-accounts.onrender.com";
    if (signal?.aborted || config?.mode !== "product" ||
        (requireNetlifyAuth && !netlifyPilot && (config.callMode !== "off" || config.relayMode != null))) return unavailable();
    // Local product mode (the launcher in VideoMeetBackend/public-auth/release): every feature is gated on a
    // field the server advertises. Absent means off, and nothing is inferred from the URL.
    const localCalls = !requireNetlifyAuth && config.callMode === "local-test" && config.callLinksEnabled === true;
    const localMeetingAI = localCalls && config.publicMeetingAI === true;
    const liveCallConfig = localCalls
      ? {signalingUrl:origin,
          createCall:signal=>createCallRoom(signal,fetchImpl),
          ...(Array.isArray(config.localIceServers) && config.localIceServers.length===0 ? {localRelayConfig:{iceServers:[]}} : {}),
          ...(localMeetingAI ? {
            publicCaptionRuntime:{createCapture:createPublicCaptionCapture,client:createPublicMeetingAIClient(fetchImpl)},
            publicHistoryClient:{...createPublicMeetingHistoryClient(fetchImpl,null),recapDrafts:config.recapDraftsEnabled===true},
            ...(config.recapDraftsEnabled === true ? {recapClient:{...createRecapClient(fetchImpl),local:true}} : {}),
          } : {})}
      : netlifyPilot && allowPublicCalling
      ? {signalingUrl:config.signalingOrigin,...createPublicCallClient(fetchImpl),
          ...(config.publicMeetingAI === true ? {
            publicCaptionRuntime:{createCapture:createPublicCaptionCapture,client:createPublicMeetingAIClient(fetchImpl)},
            publicHistoryClient:{...createPublicMeetingHistoryClient(fetchImpl,
              config.notesOrigin === "https://nottepaddapp.netlify.app" ? config.notesOrigin : null),
              ...(config.recapDraftsEnabled === true ? {recapDrafts:true} : {})},
            ...(config.recapDraftsEnabled === true ? {recapClient:createRecapClient(fetchImpl)} : {}),
          } : {})}
      : {signalingUrl:config.callMode==="off" || config.callMode==="public-pilot" ? null : origin};
    return {
      productMode: true,
      authClient: createVideoMeetAuth({ fetchImpl }),
      liveCallConfig,
      ...(config.callMode === "off" || typeof config.signupEnabled === "boolean" ? { signupEnabled: config.signupEnabled === true } : {}),
      ...(config.accountDeletionEnabled === true ? { accountDeletionEnabled: true } : {}),
      // The sample recap is not a real meeting record; no real export client is wired here.
    };
  } catch {
    return unavailable();
  }
}
