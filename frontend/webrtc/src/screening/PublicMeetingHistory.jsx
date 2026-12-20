import React,{useEffect,useRef,useState} from "react";

export function createPublicMeetingHistoryClient(fetcher=fetch){
  async function call(path,signal,body){
    const response=await fetcher(path,{signal,cache:"no-store",credentials:"same-origin",redirect:"error",
      ...(body&&{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)})});
    if(!response.ok)throw Error("Meeting history is unavailable");
    return response.status===204?null:response.json();
  }
  return {
    history:s=>call("/meeting-ai/history",s),
    ask:(question,s)=>call("/meeting-ai/speech/retained-answer",s,{question}),
    revoke:(recap,s)=>call("/meeting-ai/history-revoke",s,{roomId:recap.roomId,epoch:recap.epoch}),
  };
}

export function PublicMeetingHistory({client}){
  const pending=useRef(null),[recap,setRecap]=useState(null),[answer,setAnswer]=useState(null),
    [status,setStatus]=useState(""),[question,setQuestion]=useState(""),[confirmRemove,setConfirmRemove]=useState(false);
  function run(work,finish,loading){
    pending.current?.abort();
    const job=new AbortController();
    pending.current=job;
    setStatus(loading);
    const timer=setTimeout(()=>job.abort("timeout"),5000);
    void (async()=>{
      try{
        const value=await work(job.signal);
        if(pending.current!==job||job.signal.aborted)return;
        finish(value);
        setStatus("");
      }catch{
        if(pending.current===job)setStatus("Couldn’t reach meeting history. Try again.");
      }finally{clearTimeout(timer);}
    })();
  }
  function refresh(){run(s=>client.history(s),result=>setRecap(result?.recap??null),"Loading saved recap…");}
  useEffect(()=>{
    refresh();
    return ()=>{const old=pending.current;pending.current=null;old?.abort();};
  },[client]);
  return <section className="or-followups" aria-label="Meeting history">
    <h2>Meeting history</h2>
    {recap ? <>
      <h3>Latest saved recap</h3>
      <ul>{recap.lines.map(x=><li key={x.segmentId}>{x.text}</li>)}</ul>
      <p>These are confirmed transcript lines. They expire after one day.</p>
      {confirmRemove ? <div role="group" aria-label="Remove saved recap">
        <p>Remove this recap and its cited lines for both participants?</p>
        <button type="button" className="sr-button sr-secondary" onClick={()=>setConfirmRemove(false)}>Cancel</button>{" "}
        <button type="button" className="sr-button" onClick={()=>{
          setAnswer(null);
          run(s=>client.revoke(recap,s),()=>{setRecap(null);setConfirmRemove(false);},"Removing saved recap…");
        }}>Remove for both</button>
      </div> : <button type="button" className="sr-button sr-secondary" onClick={()=>setConfirmRemove(true)}>Remove saved recap</button>}
    </> : <p>No saved recaps yet.</p>}
    <button type="button" className="sr-button sr-secondary" onClick={refresh}>Refresh recap</button>
    <form onSubmit={e=>{
      e.preventDefault();setAnswer(null);
      if(question.trim())run(s=>client.ask(question.trim(),s),setAnswer,"Looking through saved meetings…");
    }}>
      <label>Ask about a saved meeting
        <input maxLength={250} value={question} onChange={e=>setQuestion(e.target.value)}/>
      </label>{" "}
      <button type="submit" className="sr-button sr-secondary" disabled={!question.trim()}>Find confirmed lines</button>
    </form>
    <p role="status">{status}</p>
    {answer?.status==="no_answer"&&<p>There’s no confirmed line that answers that question.</p>}
    {answer?.status==="cited_excerpts"&&answer.body?.map((x,i)=><blockquote key={i}>{x.text}<small>Saved transcript · {i+1}</small></blockquote>)}
  </section>;
}
