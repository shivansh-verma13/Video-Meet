const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const validate=(row,now)=>{
  if(!row || typeof row.roomId!=="string" || !uuid.test(row.roomId) ||
    !Number.isSafeInteger(row.expiresAt) || row.expiresAt<=now() ||
    !Number.isSafeInteger(row.consentVersion) || row.consentVersion<0 ||
    typeof row.optedIn!=="boolean" || typeof row.bothOptedIn!=="boolean" ||
    (row.bothOptedIn&&!row.optedIn)) throw Error("Meeting AI state unavailable");
  return {roomId:row.roomId,expiresAt:row.expiresAt,consentVersion:row.consentVersion,
    optedIn:row.optedIn,bothOptedIn:row.bothOptedIn};
};

// Signed redirects are exact, same-origin requests. Missing private features
// cannot turn on the public caption UI or make a browser upload audio.
export function createPublicMeetingAIClient(fetcher=fetch, now=Date.now) {
  async function request(path, method, signal, body) {
    const res=await fetcher(path,{method,signal,credentials:"same-origin",redirect:"error",cache:"no-store",
      ...(body && {headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})});
    if(res.status===404||res.status===409) return null;
    if(!res.ok)throw Error("Meeting AI state unavailable");
    return validate(await res.json(),now);
  }
  return {
    read:signal=>request("/meeting-ai/call","GET",signal),
    async consent(state,optedIn,signal) {
      const {roomId,consentVersion}=validate(state,now);
      if(typeof optedIn!=="boolean")throw TypeError("Expected a caption consent choice");
      const next=await request("/meeting-ai/call-consent","POST",signal,{roomId,consentVersion,optedIn});
      if(next && (next.roomId!==roomId || next.optedIn!==optedIn ||
        next.consentVersion<consentVersion))throw Error("Meeting changed");
      return next;
    },
  };
}
