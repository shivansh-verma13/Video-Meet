const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const validate=(row,now)=>{
  if(!row || typeof row.roomId!=="string" || !uuid.test(row.roomId) ||
    !Number.isSafeInteger(row.expiresAt) || row.expiresAt<=now() ||
    !Number.isSafeInteger(row.consentVersion) || row.consentVersion<0 ||
    typeof row.optedIn!=="boolean" || typeof row.bothOptedIn!=="boolean" ||
    (row.bothOptedIn&&!row.optedIn)) throw Error("Meeting AI state unavailable");
  return {roomId:row.roomId,expiresAt:row.expiresAt,consentVersion:row.consentVersion,
    optedIn:row.optedIn,bothOptedIn:row.bothOptedIn,
    ...(typeof row.peerOptedIn==="boolean"&&{peerOptedIn:row.peerOptedIn}),
    ...(Array.isArray(row.sharedLines)&&row.sharedLines.length<=80&&row.sharedLines.every(line=>
      uuid.test(line?.segmentId)&&typeof line.text==="string"&&line.text.trim()&&line.text.length<=1000)&&
      {sharedLines:row.bothOptedIn&&row.sharedLines.length===row.transcriptRevision?row.sharedLines:[]}),
    ...(Number.isSafeInteger(row.transcriptRevision)&&row.transcriptRevision>=0&&row.transcriptRevision<=80&&
      Number.isSafeInteger(row.keepVersion)&&row.keepVersion>=0&&typeof row.keepApproved==="boolean"&&
      typeof row.bothKeepApproved==="boolean"&&{transcriptRevision:row.transcriptRevision,keepVersion:row.keepVersion,
        keepApproved:row.keepApproved,bothKeepApproved:row.bothKeepApproved})};
};

// Signed redirects are exact, same-origin requests. Missing private features
// cannot turn on the public caption UI or make a browser upload audio.
export function createPublicMeetingAIClient(fetcher=fetch, now=Date.now) {
  async function request(path, method, signal, body, check=validate) {
    const res=await fetcher(path,{method,signal,credentials:"same-origin",redirect:"error",cache:"no-store",
      ...(body && {headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})});
    if(res.status===404||res.status===409) return null;
    if(!res.ok)throw Error("Meeting AI state unavailable");
    return check(await res.json(),now);
  }
  return {
    async confirmLine(state, clientLineId, text, signal) {
      const {roomId}=validate(state,now);
      if(!state.bothOptedIn||typeof clientLineId!=="string"||typeof text!=="string")return null;
      return request("/meeting-ai/call-speech","POST",signal,{roomId,operation:"confirm",clientLineId,text,consentVersion:state.consentVersion},row=>{
        if (!uuid.test(row?.segmentId)||!Number.isSafeInteger(row.revision)||row.revision<1)
          throw Error("Meeting AI state unavailable");
        return {segmentId:row.segmentId,revision:row.revision};
      });
    },
    async ask(state, question, signal) {
      const {roomId}=validate(state,now);
      if(!state.bothOptedIn||typeof question!=="string")return null;
      return request("/meeting-ai/call-speech","POST",signal,{roomId,operation:"ask",question,consentVersion:state.consentVersion},row=>{
        if(!["no_answer","cited_excerpts"].includes(row?.status)||!Array.isArray(row.body)||
          !Array.isArray(row.evidence)||!row.evidence.every(x=>x?.ref?.meetingId===roomId))
          throw Error("Meeting AI state unavailable");
        return row;
      });
    },
    async keep(state,approved,signal) {
      const {roomId,transcriptRevision,keepVersion,bothOptedIn}=validate(state,now);
      if(!bothOptedIn||!transcriptRevision||typeof approved!=="boolean")return null;
      const result=await request("/meeting-ai/call-keep","POST",signal,{roomId,approved,transcriptRevision,keepVersion});
      if(result&&(result.roomId!==roomId||result.keepApproved!==approved))throw Error("Meeting changed");
      return result;
    },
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


