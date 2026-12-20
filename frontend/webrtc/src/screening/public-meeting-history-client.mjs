export function createPublicMeetingHistoryClient(fetcher=fetch,notesOrigin=null){
  async function call(path,signal,body){
    const response=await fetcher(path,{signal,cache:"no-store",credentials:"same-origin",redirect:"error",
      ...(body&&{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})});
    if(!response.ok)throw Error("Meeting history is unavailable");
    return response.status===204?null:response.json();
  }
  return {
    notesOrigin,
    exportRecap:(recap,s)=>call("/meeting-ai/history-export",s,{roomId:recap.roomId,epoch:recap.epoch,revision:recap.revision}),
    history:s=>call("/meeting-ai/history",s),
    ask:(question,s)=>call("/meeting-ai/speech/retained-answer",s,{question}),
    revoke:(recap,s)=>call("/meeting-ai/history-revoke",s,{roomId:recap.roomId,epoch:recap.epoch}),
  };
}
