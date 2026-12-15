import { preparePublicRelay } from "./preparePublicRelay";

test("explicit consent transport accepts only an unexpired TURN-only lease", async () => {
  const now = Date.now(), signal = new AbortController().signal;
  const lease = {relayConfig:{iceTransportPolicy:"relay",iceServers:[{urls:"turns:relay.example.test:443",username:"fiction",credential:"fixture"}]},readyAt:now+50,expiresAt:now+60000};
  const respond = payload => async (path, options) => {
    expect(path).toBe("/videomeet/relay");
    expect(options).toMatchObject({method:"POST",credentials:"same-origin",redirect:"error",signal,headers:{"X-VideoMeet-Live-Consent":"yes"}});
    return {ok:true,json:async()=>payload};
  };
  await expect(preparePublicRelay(respond(lease),signal)).resolves.toEqual({rtc:lease.relayConfig,readyAt:lease.readyAt,expiresAt:lease.expiresAt});
  await expect(preparePublicRelay(respond({...lease,expiresAt:now-1}),signal)).rejects.toThrow("relay_unavailable");
  await expect(preparePublicRelay(respond({...lease,relayConfig:{...lease.relayConfig,iceTransportPolicy:"all"}}),signal)).rejects.toThrow("relay_unavailable");
});
