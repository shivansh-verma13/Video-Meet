export async function preparePublicRelay(fetchImpl = fetch, signal) {
  const response = await fetchImpl("/videomeet/relay", {
    method: "POST", credentials: "same-origin", cache: "no-store", redirect: "error", signal,
    headers: { Accept: "application/json", "X-VideoMeet-Live-Consent": "yes" },
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body?.code ?? "relay_unavailable");
  const rtc = body?.relayConfig, now = Date.now();
  const readyAt = body?.readyAt ?? now, expiresAt = body?.expiresAt;
  if (rtc?.iceTransportPolicy !== "relay" || !Array.isArray(rtc.iceServers) || !rtc.iceServers.length ||
      !rtc.iceServers.every(server => {
        const urls = typeof server?.urls === "string" ? [server.urls] : server?.urls;
        return Array.isArray(urls) && urls.length && urls.every(url => typeof url === "string" && /^turns?:[^\s]+$/i.test(url)) &&
          typeof server.username === "string" && server.username && typeof server.credential === "string" && server.credential;
      }) || !Number.isSafeInteger(readyAt) || !Number.isSafeInteger(expiresAt) || expiresAt <= Math.max(now, readyAt) ||
      expiresAt - now > 2 * 60 * 60 * 1000) throw new Error("relay_unavailable");
  return { rtc, readyAt, expiresAt };
}
