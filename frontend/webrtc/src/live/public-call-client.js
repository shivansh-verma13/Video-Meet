const TURN_URL=/^turns?:global\.turn\.getbaton\.io:(3478|443)\?transport=(udp|tcp)$/;

export function createPublicCallClient(fetchImpl,now=Date.now) {
  async function request(path,signal) {
    try {
      const res=await fetchImpl(path,{
        method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",signal,
        headers:{Accept:"application/json","X-VideoMeet-Live-Consent":"yes"},
      });
      if (!res.ok || !/^application\/json(?:\s*;|$)/i.test(res.headers.get("content-type")??"")) {
        const codes={401:"sign_in_required",403:"live_setup_refused",429:"pilot_at_capacity"};
        // A known relay denial can carry more information than HTTP 503 alone.
        // Do not accept arbitrary provider text or error codes from other endpoints.
        if (path === "/videomeet/relay" && res.status === 503 &&
            /^application\/json(?:\s*;|$)/i.test(res.headers.get("content-type") ?? "")) {
          const reason = await res.json().catch(() => null);
          if (reason?.code === "pilot_data_limit") throw {code:"pilot_data_limit"};
        }
        throw {code:codes[res.status]??"relay_unavailable"};
      }
      return await res.json();
    } catch (error) {
      throw Object.assign(new Error("Live setup is unavailable."),{code:error?.code??"relay_unavailable"});
    }
  }
  return {
    async prepareRelay(signal) {
      const data=await request("/videomeet/relay",signal);
      const nowMs=now(), readyAt=data?.readyAt??nowMs, config=data?.relayConfig;
      const server=config?.iceServers?.[0];
      if (!Number.isSafeInteger(data?.expiresAt) || !Number.isSafeInteger(readyAt) ||
          data.expiresAt<=Math.max(nowMs,readyAt) || data.expiresAt>nowMs+610_000 ||
          config?.iceTransportPolicy!=="relay"||!Array.isArray(config.iceServers)||config.iceServers.length!==1||
          !Array.isArray(server?.urls)||server.urls.length<2||server.urls.length>3||
          !server.urls.every(url=>typeof url==="string"&&TURN_URL.test(url))||
          !server.urls.includes("turns:global.turn.getbaton.io:443?transport=tcp")||
          typeof server.username!=="string"||!server.username||server.username.length>200||
          typeof server.credential!=="string"||!server.credential||server.credential.length>100) {
        throw new Error("Invalid relay configuration.");
      }
      return {relayConfig:{iceTransportPolicy:"relay",iceServers:[{
        urls:[...server.urls],username:server.username,credential:server.credential,
      }]},readyAt,expiresAt:data.expiresAt};
    },
    async getSocketTicket(signal) {
      const data=await request("/videomeet/socket-ticket",signal), current=now();
      if (typeof data?.ticket!=="string"||!/^[a-zA-Z0-9_-]{43}$/.test(data.ticket)||
          !Number.isSafeInteger(data.expiresAt)||data.expiresAt<=current||data.expiresAt>current+25_000) {
        throw new Error("Invalid signaling ticket.");
      }
      return data.ticket;
    },
  };
}
