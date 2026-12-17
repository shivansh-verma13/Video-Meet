// Review only. A future authenticated staging launcher must deliberately emit
// this capability. A public, sample, or copied configuration cannot enable it.
const privateOrigin = "https://videomeet-ai-staging.onrender.com";
const id=v=>typeof v==="string"&&/^[a-zA-Z0-9_-]{1,128}$/.test(v);

export function createLiveSpeechTransport({origin,config,fetcher=globalThis.fetch} = {}) {
  if (origin!==privateOrigin || config?.mode!=="product" ||
      config?.meetingAI?.deployment!=="private-staging" ||
      config?.meetingAI?.liveSpeech!=="consented-local-v1" || typeof fetcher!=="function") return null;
  async function request(path,body,signal){
    if(signal?.aborted)return null;
    try{
      const res=await fetcher("/meeting-ai/live-speech/"+path,{
        method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json"},
        credentials:"same-origin",redirect:"error",cache:"no-store",signal,body:JSON.stringify(body),
      });
      if(!res.ok || signal?.aborted || !/^application\/json(?:\s*;|$)/i.test(res.headers.get("Content-Type")??""))return null;
      const result=await res.json();
      return signal?.aborted?null:result;
    }catch{return null;}
  }
  const control=async(path,data,signal)=>{
    const r=await request(path,data,signal);
    if(!id(r?.roomId)||!id(r.epoch)||typeof r.granted!=="boolean"||
       typeof r.consented!=="boolean"||(r.consented&&!r.granted))return null;
    if(path==="consent"&&(r.roomId!==data.roomId||r.granted!==data.granted||
        (data.granted?r.epoch!==data.epoch:r.epoch===data.epoch)))return null;
    return {roomId:r.roomId,epoch:r.epoch,granted:r.granted,consented:r.consented};
  };
  return {
    scope:signal=>control("scope",{},signal),
    setConsent({roomId,epoch,granted,signal}={}){
      if(!id(roomId)||!id(epoch)||typeof granted!=="boolean")return Promise.resolve(null);
      return control("consent",{roomId,epoch,granted},signal);
    },
    async readConsent({roomId,epoch,signal}={}){
      if(!id(roomId)||!id(epoch))return null;
      const r=await request("lease",{roomId,epoch},signal);
      if(r?.roomId!==roomId||r.epoch!==epoch||r.granted!==true||
         r.allParticipants!==true||!Number.isSafeInteger(r.expiresAt))return null;
      return {roomId,epoch,granted:true,allParticipants:true,expiresAt:r.expiresAt};
    },
    async publishText({roomId,epoch,streamId,ordinal,text,signal}={}){
      if(![roomId,epoch,streamId].every(id)||!Number.isSafeInteger(ordinal)||ordinal<0||ordinal>=80||
         typeof text!=="string"||!text.trim()||text.length>1000)return false;
      const r=await request("segments",{roomId,epoch,streamId,ordinal,text},signal);
      return r?.accepted===true&&Number.isSafeInteger(r.revision)&&r.revision>=0;
    },
  };
}
