import {useEffect,useRef,useState} from "react";
import {createConsentBoundSpeech} from "../screening/consentBoundSpeech.mjs";

const description={
  listening_locally:"Listening on this device.",
  local_speech_unavailable:"This browser couldn’t start local transcription. The call still works.",
  local_speech_unsupported:"This browser doesn’t provide on-device transcription.",
  local_language_unavailable:"The English (US) on-device language pack isn’t available in this browser.",
  local_pack_required:"Install the English (US) language pack to transcribe on this device.",
  local_pack_cannot_install:"This browser can’t install the English (US) on-device language pack.",
  local_pack_downloading:"The language pack is downloading. Try Start again when it finishes.",
  local_pack_install_failed:"The language pack didn’t install. Transcription is still off.",
  local_speech_check_failed:"Couldn’t check on-device transcription support. The call still works.",
  local_speech_ready:"Language pack ready. Click Start to begin transcription.",
  consent_unavailable:"Transcript consent could not be confirmed. Transcription is off.",
  consent_expired:"Transcript consent expired. Transcription stopped.",
  consent_or_track_changed:"The call or microphone changed. Transcription stopped.",
  ingest_failed:"The transcript couldn’t be sent. Transcription stopped.",
  stopped:"Transcription is off.",
};

export default function PrivateTranscriptReview({transport,track,connected,inCall,muted}){
  const [scope,setScope]=useState(null),[status,setStatus]=useState(""),[count,setCount]=useState(0),[pack,setPack]=useState(""),[installing,setInstalling]=useState(false);
  const controller=useRef(null),request=useRef(null),inFlight=useRef(false),generation=useRef(0);
  const available=connected&&inCall&&!!track;
  useEffect(()=>{
    if(!available){setScope(null);setCount(0);setStatus("");return undefined;}
    setScope(null);setCount(0);setPack("");setInstalling(false);
    const cancel=new AbortController();
    request.current=cancel;
    const recognition=window.SpeechRecognition??window.webkitSpeechRecognition;
    controller.current=createConsentBoundSpeech({
      enabled:true,Recognition:recognition,readConsent:transport.readConsent,
      async publishText(data){
        const saved=await transport.publishText(data);
        if(saved&&!cancel.signal.aborted&&!data.signal.aborted)setCount(c=>c+1);
        return saved;
      },
      onStatus(value){if(!cancel.signal.aborted){setPack(value);setStatus(description[value]??"Transcription is off.");}},
    });
    let polling=false;
    async function load(){
      if(polling||inFlight.current||cancel.signal.aborted)return;
      polling=true;
      const ticket=generation.current;
      try{
        const next=await transport.scope(cancel.signal);
        if(!cancel.signal.aborted&&!inFlight.current&&generation.current===ticket)setScope(next);
      }finally{polling=false;}
    }
    void load();
    const timer=setInterval(load,2000);
    return ()=>{cancel.abort();clearInterval(timer);controller.current?.stop();controller.current=null;request.current=null;};
  },[transport,available,track]);
  useEffect(()=>{
    controller.current?.update({roomId:scope?.roomId,epoch:scope?.epoch,track,granted:!muted&&scope?.consented===true});
  },[scope,muted,track]);
  async function toggleConsent(){
    const pending=request.current;
    if(!scope||!pending||inFlight.current)return;
    if(scope.granted){controller.current?.stop();setCount(0);}
    generation.current++;
    inFlight.current=true;
    setStatus("Checking your transcript preference…");
    try{
      const result=await transport.setConsent({
        roomId:scope.roomId,epoch:scope.epoch,granted:!scope.granted,signal:pending.signal,
      });
      if(pending.signal.aborted)return;
      setScope(result);
      setStatus(result?"Transcript preference recorded.":"Couldn’t confirm that change. Transcription is off.");
      if(!result) controller.current?.stop();
    }finally{inFlight.current=false;}
  }
  async function installLanguage(){
    const pending=request.current;
    if(!pending||installing||pack!=="local_pack_required")return;
    const ready=controller.current?.installPack("en-US");
    if(!ready)return;
    setInstalling(true);
    setStatus("Installing the English language pack. Transcription is still off.");
    const result=await ready;
    if(!pending.signal.aborted){
      setInstalling(false);
      setPack(result);
      setStatus(description[result]??"Transcription is off.");
    }
  }
  return <section className="sr-card sr-live-connect" aria-label="Private transcription review">
    <h2>Private transcription review</h2>
    <p>Use test speech only. Both people must allow transcription. Speech is processed on your device. This review sends text to the private test server but does not save audio or export to Notes.</p>
    <p>{!scope?"Connect the call before opting in.":scope.consented?"Both participants have opted in.":scope.granted?"Waiting for the other participant.":"Transcription is off."}</p>
    <button type="button" className="sr-button sr-secondary" disabled={!scope} onClick={toggleConsent}>{scope?.granted?"Withdraw transcript consent":"Allow transcription"}</button>{" "}
    <button type="button" className="sr-button sr-secondary" disabled={!scope?.consented||muted||!available||!controller.current||installing}
      onClick={()=>{if(!inFlight.current)void controller.current?.start({roomId:scope.roomId,epoch:scope.epoch,track});}}>Start on-device transcription</button>
    {pack==="local_pack_required"&&<button type="button" disabled={installing} className="sr-button sr-secondary"
      onClick={installLanguage}>Install English language pack</button>}
    <p role="status">{status}{count>0&&` Test segments received: ${count}.`}</p>
  </section>;
}
