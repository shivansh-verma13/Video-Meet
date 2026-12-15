import { validSignalingOrigin } from "./live/live-config.js";
import { createVideoMeetAuth } from "./screening/videoMeetAuth.js";

// Product mode must be explicitly advertised by this deployment, never inferred from a URL or sample state.
export async function loadVideoMeetConfig({ offline = false, origin, fetchImpl, signal } = {}) {
  if (offline || !validSignalingOrigin(origin) || typeof fetchImpl !== "function") return {};
  try {
    const response = await fetchImpl("/videomeet/config", {
      credentials: "same-origin", cache: "no-store", redirect: "error", signal,
      headers: { Accept: "application/json" },
    });
    if (signal?.aborted || !response.ok || !/^application\/json(?:\s*;|$)/i.test(response.headers.get("content-type") ?? "")) return {};
    const config = await response.json();
    if (signal?.aborted || config?.mode !== "product") return {};
    const relayMode = ["public-pilot", "invite-beta"].includes(config.callMode) && config.relayMode === config.callMode ? config.callMode : null;
    const direct = config.callMode === "local-test" && /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?$/.test(origin);
    return {
      productMode: true,
      authClient: createVideoMeetAuth({ fetchImpl }),
      liveCallConfig: { signalingUrl: relayMode || direct ? origin : null, ...(relayMode ? { relayMode } : {}) },
      ...(config.callMode === "off" || typeof config.signupEnabled === "boolean" ? { signupEnabled: config.signupEnabled === true } : {}),
      ...(config.accountDeletionEnabled === true ? { accountDeletionEnabled: true } : {}),
      // The sample recap is not a real meeting record; no real export client is wired here.
    };
  } catch {
    return {};
  }
}
