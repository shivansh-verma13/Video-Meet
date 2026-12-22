import {startNotesExport} from "../meeting-note/export-handoff.mjs";
import React,{useEffect,useRef,useState} from "react";
import {Link,useInRouterContext} from "react-router-dom";
import {base} from "./fixtures.js";

// `waitForSaved`: the person just left a call with kept lines. Saving happens a moment after hang-up, so an empty
// list is retried a few times before it is reported as empty.
export function PublicMeetingHistory({client,waitForSaved=false,onRemoved}){
  const inRouter=useInRouterContext(),retries=useRef(waitForSaved?5:0),retryTimer=useRef(null);
  const exportJob=useRef(null),pending=useRef(null),[recaps,setRecaps]=useState([]),[selected,setSelected]=useState(""),[answer,setAnswer]=useState(null),
    [status,setStatus]=useState(""),[question,setQuestion]=useState(""),[confirmRemove,setConfirmRemove]=useState(false);
  const recap=recaps.find(item=>item.roomId===selected)??recaps[0]??null;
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
  function refresh(){run(s=>client.history(s),result=>{
    const list=Array.isArray(result?.recaps)?result.recaps:result?.recap?[result.recap]:[];
    setRecaps(list);
    if(!list.length&&retries.current>0){retries.current--;retryTimer.current=setTimeout(refresh,1000);}
  },"Loading saved recap…");}
  useEffect(()=>{
    refresh();
    return ()=>{clearTimeout(retryTimer.current);const old=pending.current;pending.current=null;old?.abort();exportJob.current?.abort();exportJob.current=null;};
  },[client]);
  function openNotes(){
    if(!recap?.canExport||!client.notesOrigin||exportJob.current)return;
    const job=new AbortController();
    exportJob.current=job;
    try {
      const task=startNotesExport({windowRef:window,notesOrigin:client.notesOrigin,proposalId:recap.roomId,
        createRequest:({signal})=>client.exportRecap(recap,signal),signal:job.signal});
      setStatus("Opening Notes for separate sign-in and save confirmation…");
      void task.then(({outcome})=>{
        if(exportJob.current!==job)return;
        const messages={saved:"Saved to Notes.",declined:"Notes export canceled.",expired:"Notes export expired.",
          "popup-blocked":"Allow the Notes popup and try again.",failed:"Notes export unavailable. Try again."};
        setStatus(messages[outcome]||"Notes export unavailable.");
      }).catch(()=>{if(exportJob.current===job)setStatus("Notes export unavailable. Try again.");})
        .finally(()=>{if(exportJob.current===job)exportJob.current=null;});
    }catch{exportJob.current=null;setStatus("Notes export unavailable. Try again.");}
  }
  return <section className="or-followups" aria-label="Meeting history">
    <h2>Meeting history</h2>
    {recap ? <>
      {recaps.length>1&&<label>Saved meeting
        <select value={recap.roomId} onChange={e=>{
          pending.current?.abort();pending.current=null;exportJob.current?.abort();
          setSelected(e.target.value);setAnswer(null);setConfirmRemove(false);setStatus("");
        }}>{recaps.map((item,index)=><option key={item.roomId} value={item.roomId}>Meeting {index+1}</option>)}</select>
      </label>}
      <h3>{recap===recaps[0]?"Latest saved recap":"Saved recap"}</h3>
      <ul>{recap.lines.map(x=><li key={x.segmentId}>{x.text}</li>)}</ul>
      <p>These are confirmed transcript lines. They expire after one day.</p>
      {client.recapDrafts===true&&inRouter&&recap.epoch&&<p><Link className="sr-button" to={base+"/recap/"+encodeURIComponent(recap.roomId)+"?epoch="+encodeURIComponent(recap.epoch)}>Review draft recap</Link> A private draft built from these lines. Only you see it, and you approve it.</p>}
      {recap.canExport&&client.notesOrigin&&<p><button type="button" className="sr-button sr-secondary" onClick={openNotes}>
        Open in Notes</button> Notes gets the confirmed lines, not your recap draft. You’ll sign in separately and confirm the save.</p>}
      {confirmRemove ? <div role="group" aria-label="Remove saved recap">
        <p>Remove this recap and its cited lines for both participants?</p>
        <button type="button" className="sr-button sr-secondary" onClick={()=>setConfirmRemove(false)}>Cancel</button>{" "}
        <button type="button" className="sr-button" onClick={()=>{
          exportJob.current?.abort();
          setAnswer(null);
          run(s=>client.revoke(recap,s),()=>{setRecaps(items=>items.filter(item=>item.roomId!==recap.roomId));setSelected("");setConfirmRemove(false);onRemoved?.();},"Removing saved recap…");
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
