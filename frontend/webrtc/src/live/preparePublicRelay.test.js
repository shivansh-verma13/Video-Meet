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

test("public pilot can honor explicit direct mode only with an authenticated TURN fallback", async () => {
  const now = Date.now(), signal = new AbortController().signal;
  const iceServers = [{urls:"stun:fixture.example.test"}, {urls:"turns:fixture.example.test:443",username:"fiction",credential:"fixture"}];
  const offer = {relayConfig:{iceTransportPolicy:"all",iceServers},expiresAt:now+60000};
  const respond = payload => async () => ({ok:true,json:async()=>payload});
  await expect(preparePublicRelay(respond(offer),signal)).rejects.toThrow("relay_unavailable");
  await expect(preparePublicRelay(respond(offer),signal,{allowDirectFallback:true})).resolves.toMatchObject({rtc:{iceTransportPolicy:"all",iceServers}});
  await expect(preparePublicRelay(respond({...offer,relayConfig:{iceTransportPolicy:"all",iceServers:iceServers.slice(0,1)}}),signal,{allowDirectFallback:true})).rejects.toThrow("relay_unavailable");
});
