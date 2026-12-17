import {createPublicCallClient} from "./live/public-call-client.js";
import { validSignalingOrigin } from "./live/live-config.js";
import { createMeetingAiApi } from "./screening/meetingAiApi.js";
import { createLiveSpeechTransport } from "./screening/liveSpeechTransport.mjs";
import { createVideoMeetAuth } from "./screening/videoMeetAuth.js";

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
    const transcriptReview = !requireNetlifyAuth && config.callMode==="private-ai-review"
      ? createLiveSpeechTransport({origin,config,fetcher:fetchImpl}) : null;
    const liveCallConfig = netlifyPilot && allowPublicCalling
      ? {signalingUrl:config.signalingOrigin,...createPublicCallClient(fetchImpl)}
      : config.callMode==="private-ai-review"
        ? {signalingUrl:transcriptReview?origin:null,...(transcriptReview&&{transcriptReview})}
        : {signalingUrl:config.callMode==="off" || config.callMode==="public-pilot" ? null : origin};
    const meetingAi = !requireNetlifyAuth && createMeetingAiApi({ origin, config, fetchImpl });
    return {
      ...(meetingAi && { meetingAi }),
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
