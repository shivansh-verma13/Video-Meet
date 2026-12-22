import {useCallback,useEffect,useRef,useState} from "react";

const blank={phase:"off",drafts:[],shared:[],answer:null,busy:false,scope:null,error:"",notice:""};
export const PEER_WITHDREW="The other participant turned captions off. Captions are off until you both agree again.";
const noCaps="Captions couldn’t start on this device. The call still works.";
const available=(runtime)=>typeof runtime?.createCapture==="function"&&typeof runtime?.client?.read==="function";

// Only a release-checked app entry may supply a runtime. The approved capture
// can observe the existing outbound track, never this participant's remote track.
export function usePublicMeetingCaptions(runtime,{connected,callId,track,muted}){
  const active=available(runtime)&&connected&&typeof callId==="string"&&callId.length>0;
  const current=useRef(null);
  const [view,display]=useState(blank);
  const stopCapture=useCallback(rec=>{
    rec.generation++;
    const cap=rec.capture;
    rec.capture=null;
    cap?.cancel();
  },[]);
  const patch=useCallback((rec,change)=>{
    if(current.current===rec)display(prev=>prev.owner===rec?{...prev,...change}:prev);
  },[]);
  useEffect(()=>{
    if(!active)return;
    const rec={callId,runtime,scope:null,revision:0,generation:0,paused:false,writing:false,asking:false,choosing:false,capture:null,
      poll:null,abort:new AbortController()};
    current.current=rec;
    display({...blank,owner:rec});
    const poll=async()=>{
      if(current.current!==rec)return;
      const version=rec.revision;
      const timeout=new AbortController();
      rec.poll=timeout;
      const timer=setTimeout(()=>timeout.abort(),4000);
      try{
        const state=await runtime.client.read(timeout.signal);
        if(current.current!==rec||version!==rec.revision||rec.choosing||rec.keeping)return;
        // A changed local version means the earlier transcript cannot be reused.
        const changed=state?.roomId!==rec.scope?.roomId||state?.consentVersion!==rec.scope?.consentVersion;
        // Both had agreed, and in the same meeting that is no longer true. This poll is never one that overlaps
        // this person's own choice (those are dropped above), so the other person withdrew.
        const peerWithdrew=Boolean(rec.scope?.bothOptedIn&&!state?.bothOptedIn&&state?.roomId===rec.scope.roomId);
        rec.scope=state;
        if(peerWithdrew)patch(rec,{notice:PEER_WITHDREW});
        else if(state?.bothOptedIn)patch(rec,{notice:""});
        if(changed||!state?.bothOptedIn) {
          stopCapture(rec);
          patch(rec,{drafts:[],shared:[],partial:"",answer:null,phase:"off",busy:false});
        }
        patch(rec,{scope:state});
      }catch{
        if(current.current===rec&&version===rec.revision&&!rec.choosing){
          stopCapture(rec);
          rec.scope=null;
          patch(rec,{...blank,owner:rec,partial:"",error:"Caption consent couldn’t be checked."});
        }
      }finally{
        clearTimeout(timer);
        if(current.current===rec)rec.timer=setTimeout(poll,1200);
      }
    };
    void poll();
    return ()=>{
      if(current.current===rec)current.current=null;
      rec.abort.abort();rec.poll?.abort();clearTimeout(rec.timer);
      stopCapture(rec);
    };
  },[active,callId,runtime,patch,stopCapture]);
  const scope=view.scope;
  const eligible=active&&view.owner===current.current&&view.owner?.callId===callId&&
    Boolean(scope?.bothOptedIn)&&!view.owner?.paused;
  const captureAllowed=eligible&&track?.kind==="audio"&&!muted;
  const [retry,setRetry]=useState(0);
  useEffect(()=>{
    const rec=current.current;
    if(!rec||!captureAllowed)return;
    const generation=++rec.generation, id=rec.scope?.roomId;
    const permitted=()=>current.current===rec&&rec.generation===generation&&
      rec.scope?.roomId===id&&rec.scope?.bothOptedIn===true&&!rec.paused&&!muted;
    let ordinal=0;
    const namespace=globalThis.crypto.randomUUID();
    const failed=()=>{
      if(!permitted())return;
      stopCapture(rec);
      patch(rec,{phase:"failed",error:noCaps});
    };
    try{
      const capture=runtime.createCapture({
        isGranted:permitted,
        onPartial:text=>{
          if(permitted()&&typeof text==="string")patch(rec,{partial:text.slice(0,1000)});
        },
        onSegment:({text})=>{
          if(!permitted()||typeof text!=="string"||!text.trim()||text.length>1000)return;
          const entry={text:text.trim(),id:namespace+"-"+ordinal++};
          display(prev=>prev.owner===rec?{...prev,partial:"",drafts:[...prev.drafts,entry].slice(-30)}:prev);
        },
        onStatus:failed,
      });
      rec.capture=capture;
      patch(rec,{phase:"preparing",error:""});
      // The runtime starts only after both people agreed. It does not acquire mic permission.
      Promise.resolve(capture.start({epoch:id,track,lang:"en-US"})).then(ok=>{
        if(!permitted())return;
        if(ok===true)patch(rec,{phase:"live"});
        else failed();
      },failed);
    }catch{failed();}
    return ()=>{if(rec.generation===generation)stopCapture(rec);};
  },[runtime,track,muted,captureAllowed,scope?.roomId,scope?.consentVersion,retry,patch,stopCapture]);
  if(!active||view.owner?.callId!==callId||view.owner!==current.current||!scope)return null;
  const rec=view.owner;
  const currentScope=()=>current.current===rec&&rec.scope?.roomId===scope.roomId;
  // A poll that began before this mutation cannot overwrite its result.
  async function consent(optedIn){
    if(!currentScope()||rec.choosing)return;
    rec.choosing=true;rec.revision++;rec.paused=true;
    stopCapture(rec);
    patch(rec,{busy:true,phase:"off",drafts:[],shared:[],answer:null,partial:"",error:"",notice:""});
    const before=rec.scope;
    try{
      const changed=await runtime.client.consent(before,optedIn,rec.abort.signal);
      if(!currentScope())return;
      if(!changed)throw Error();
      rec.scope=changed;
      rec.paused=!optedIn;
      patch(rec,{scope:changed});
    }catch{
      if(currentScope())patch(rec,{error:optedIn?"Couldn’t enable captions. Try again.":"Stopped locally. Couldn’t confirm withdrawal; leave the call to end shared captions."});
    }finally{
      rec.choosing=false;patch(rec,{busy:false});
    }
  }
  async function confirm(line,text){
    if(!currentScope()||rec.paused||!rec.scope.bothOptedIn||rec.writing||typeof text!=="string"||!text.trim())return;
    const version=rec.scope.consentVersion;
    rec.writing=true;
    try{
      const result=await runtime.client.confirmLine(rec.scope,line.id,text.trim(),rec.abort.signal);
      if(!currentScope()||rec.paused||rec.scope.consentVersion!==version||!rec.scope.bothOptedIn)return;
      if(!result)throw Error();
      display(prev=>prev.owner===rec?{...prev,error:"",drafts:prev.drafts.filter(x=>x.id!==line.id),
        shared:[...prev.shared,{id:result.segmentId,text:text.trim()}]}:prev);
    }catch{
      if(currentScope()&&!rec.paused&&rec.scope.consentVersion===version)patch(rec,{error:"Couldn’t share that line. Try again."});
    }finally{rec.writing=false;}
  }
  async function ask(question){
    if(!currentScope()||rec.paused||!rec.scope.bothOptedIn||rec.asking||typeof question!=="string"||!question.trim())return;
    const version=rec.scope.consentVersion;
    rec.asking=true;patch(rec,{answer:null,asking:true,error:""});
    try{
      const answer=await runtime.client.ask(rec.scope,question.trim(),rec.abort.signal);
      if(!currentScope()||rec.paused||rec.scope.consentVersion!==version||!rec.scope.bothOptedIn)return;
      if(!answer)throw Error();
      patch(rec,{answer});
    }catch{
      if(currentScope()&&!rec.paused&&rec.scope.consentVersion===version)patch(rec,{error:"Couldn’t answer that question. Try again."});
    }finally{rec.asking=false;patch(rec,{asking:false});}
  }
  async function keep(approved){
    if(!currentScope()||rec.paused||rec.keeping||rec.choosing)return;
    const version=rec.scope.consentVersion;
    rec.keeping=true;rec.revision++;patch(rec,{keeping:true,error:""});
    try{
      const next=await runtime.client.keep(rec.scope,approved,rec.abort.signal);
      if(!currentScope()||rec.paused||rec.scope.consentVersion!==version)return;
      if(!next)throw Error();
      rec.revision++;rec.scope=next;
      patch(rec,{scope:next});
    }catch{
      if(currentScope()&&!rec.paused&&rec.scope.consentVersion===version)patch(rec,{error:"That choice couldn’t be saved. Check the latest transcript and try again."});
    }finally{rec.keeping=false;patch(rec,{keeping:false});}
  }
  return {...view,consent,confirm,ask,keep,retry:()=>setRetry(value=>value+1),eligible,
    // Never expose an earlier session's transcript across a mute/withdrawal transition.
    draftCaption:captureAllowed?(view.partial||view.drafts.at(-1)?.text):""};
}

