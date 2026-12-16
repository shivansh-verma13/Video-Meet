import { validSignalingOrigin } from "./live/live-config.js";
import { createVideoMeetAuth } from "./screening/videoMeetAuth.js";

// Product mode must be explicitly advertised by this deployment, never inferred from a URL or sample state.
export const NETLIFY_ACCOUNT_ORIGIN = "https://videomeeet.netlify.app";

export async function loadVideoMeetConfig({ offline = false, origin, fetchImpl, signal, requireNetlifyAuth = false } = {}) {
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
    if (signal?.aborted || config?.mode !== "product" ||
        (requireNetlifyAuth && (config.callMode !== "off" || config.relayMode != null))) return unavailable();
    return {
      productMode: true,
      authClient: createVideoMeetAuth({ fetchImpl }),
      liveCallConfig: { signalingUrl: config.callMode === "off" ? null : origin },
      ...(config.callMode === "off" || typeof config.signupEnabled === "boolean" ? { signupEnabled: config.signupEnabled === true } : {}),
      ...(config.accountDeletionEnabled === true ? { accountDeletionEnabled: true } : {}),
      // The sample recap is not a real meeting record; no real export client is wired here.
    };
  } catch {
    return unavailable();
  }
}
