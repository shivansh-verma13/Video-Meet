export async function preparePublicRelay(fetchImpl = fetch, signal, {allowDirectFallback = false} = {}) {
  const response = await fetchImpl("/videomeet/relay", {
    method: "POST", credentials: "same-origin", cache: "no-store", redirect: "error", signal,
    headers: { Accept: "application/json", "X-VideoMeet-Live-Consent": "yes" },
  });
  const body = await response.json();
  if (!response.ok) throw new Error(body?.code ?? "relay_unavailable");
  const rtc = body?.relayConfig, now = Date.now();
  const readyAt = body?.readyAt ?? now, expiresAt = body?.expiresAt;
  const direct = allowDirectFallback && rtc?.iceTransportPolicy === "all";
  if ((!direct && rtc?.iceTransportPolicy !== "relay") || !Array.isArray(rtc.iceServers) ||
      !rtc.iceServers.length || rtc.iceServers.length > 16 ||
      !Number.isSafeInteger(readyAt) || !Number.isSafeInteger(expiresAt) || expiresAt <= Math.max(now, readyAt) ||
      expiresAt - now > 2 * 60 * 60 * 1000) throw new Error("relay_unavailable");
  let sawTurn = false;
  const iceServers = rtc.iceServers.map(server => {
    const urls = typeof server?.urls === "string" ? [server.urls] : server?.urls;
    if (!Array.isArray(urls) || !urls.length || urls.length > 16 ||
        urls.some(url => typeof url !== "string" || url.length > 2048 || !/^(turns?|stuns?):[^\s]+$/i.test(url))) {
      throw new Error("relay_unavailable");
    }
    const turn = urls.some(url => /^turns?:/i.test(url)), stun = urls.some(url => /^stuns?:/i.test(url));
    if ((!direct && stun) || (turn && (typeof server.username !== "string" || !server.username ||
        typeof server.credential !== "string" || !server.credential))) throw new Error("relay_unavailable");
    if (turn) sawTurn = true;
    return {urls: typeof server.urls === "string" ? urls[0] : [...urls], ...(turn ? {username:server.username,credential:server.credential} : {})};
  });
  if (!sawTurn) throw new Error("relay_unavailable");
  return { rtc: {iceTransportPolicy:rtc.iceTransportPolicy,iceServers}, readyAt, expiresAt };
}
