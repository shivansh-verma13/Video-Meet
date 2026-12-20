import React,{useState} from "react";

function ReviewLine({line,onConfirm}){
  const [text,setText]=useState(line.text);
  return <li><label>Check what you said
    <input value={text} maxLength={1000} onChange={e=>setText(e.target.value)}/>
    </label>{" "}
    <button className="sr-button sr-secondary" type="button" disabled={!text.trim()} onClick={()=>onConfirm(line,text)}>Confirm and share line</button>
  </li>;
}
export function PublicMeetingTranscript({review,id,close}){
  const [question,setQuestion]=useState("");
  return <aside className="vm-stage-transcript" id={id} aria-label="Transcript">
    <div className="vm-stage-drawer-heading"><h2>Transcript</h2><button className="sr-button sr-secondary" type="button" onClick={close} aria-label="Close transcript">×</button></div>
    {!review.scope.optedIn ? <p>Turn on captions to review and share your own lines. The other participant also needs to agree.</p> :
      !review.eligible ? <p>Shared captions aren’t active. Both people need to agree.</p> :
      <>
        <p>Only lines you check and share can be used to answer questions.</p>
        {review.drafts.length>0&&<ul>{review.drafts.map(line=><ReviewLine key={line.id} line={line} onConfirm={review.confirm}/>)}</ul>}
        {review.scope.sharedLines?.length>0&&<ul aria-label="Shared confirmed lines">{review.scope.sharedLines.map(line=><li key={line.segmentId}>{line.text}</li>)}</ul>}
        {review.scope.transcriptRevision>0 && <section aria-label="After the call">
          <p>{review.scope.bothKeepApproved
            ? "Both people approved. The confirmed lines will be kept for one day when you hang up."
            : review.scope.keepApproved ? "Waiting for the other participant to approve these lines."
            : "Keep these confirmed lines for one day? Both participants must approve."}</p>
          <button type="button" className="sr-button sr-secondary" disabled={review.keeping||review.scope.sharedLines?.length!==review.scope.transcriptRevision}
            onClick={()=>void review.keep(!review.scope.keepApproved)}>
            {review.scope.keepApproved?"Don’t keep these lines":"Keep confirmed lines"}
          </button>
        </section>}
        <form className="vm-transcript-question" onSubmit={e=>{e.preventDefault();void review.ask(question);}}>
          <label>Question about shared lines
            <input value={question} maxLength={250} onChange={e=>setQuestion(e.target.value)} placeholder="Type a question"/>
          </label>
          <button type="submit" className="sr-button sr-secondary" aria-label="Send question" disabled={review.asking||!question.trim()}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5m-6 6 6-6 6 6"/></svg>
          </button>
        </form>
        <div role="status">
          {review.asking ? "Looking through shared lines…" : review.answer?.status==="no_answer"
            ? "The shared transcript doesn’t answer that yet." : review.answer?.body?.map((quote,index)=><blockquote key={index}>{quote.text}<small>Confirmed transcript · {index+1}</small></blockquote>)}
        </div>
      </>}
  </aside>;
}

