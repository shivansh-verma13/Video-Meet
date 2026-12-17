import assert from "node:assert/strict";
import test from "node:test";
import {createConsentBoundSpeech} from "./consentBoundSpeech.mjs";

const turn=()=>new Promise(r=>setImmediate(r));
function fixture(options={}) {
  const roomId="meeting-A",epoch="epoch-A",texts=[],states=[];
  const track=Object.assign(new EventTarget(),{kind:"audio",readyState:"live",enabled:true,muted:false});
  let time=100, current, numReads=0;
  const timers=new Map();
  const lease={roomId,epoch,granted:true,allParticipants:true,expiresAt:5000};
  class Recognition {
    static available=async()=> "available";
    processLocally=false;
    quality="";
    start(selected) { assert.equal(selected,track); assert.equal(this.processLocally,true); current=this; }
    abort(){this.aborted=true;}
  }
  const controller=createConsentBoundSpeech({
    enabled:true, Recognition, publishText:async v=>{texts.push(v);return true;},
    readConsent:async x=>{numReads++;return options.read ? options.read(x,numReads,lease) : lease;},
    onStatus:s=>states.push(s),now:()=>time,schedule:(fn,delay)=>{timers.set(fn,time+delay);return fn;},
    unschedule:fn=>timers.delete(fn),
  });
  return {controller,track,texts,states,lease,Recognition,
    start:()=>controller.start({roomId,epoch,track}), current:()=>current,
    elapse:until=>{time=until; for(const [fn,at] of [...timers].sort((a,b)=>a[1]-b[1])){
      if(at<=time && timers.delete(fn))fn();
    }},
    speak:text=>current.onresult({resultIndex:0,results:[Object.assign([{transcript:text}],{isFinal:true})]}),
  };
}
test("no recognition without both participants or on-device speech support",async()=>{
  const f=fixture(); f.lease.allParticipants=false;
  assert.equal(await f.start(),false);
  assert.equal(f.current(),undefined);
  const g=fixture(); g.Recognition.available=async()=> "downloadable";
  assert.equal(await g.start(),false);
  assert.deepEqual(g.states,["local_pack_cannot_install"]);
});
test("only final local text uses a fresh consent check and expiry stops capture",async()=>{
  const f=fixture();
  assert.equal(await f.start(),true);
  f.speak("Fictional evidence only.");
  await turn();
  const [item]=f.texts;
  assert.equal(item.text,"Fictional evidence only.");
  assert.equal(item.roomId,"meeting-A");
  assert.equal(item.epoch,"epoch-A");
  assert.equal(item.signal.aborted,false);
  assert.deepEqual(Object.keys(item).sort(),["epoch","ordinal","roomId","signal","streamId","text"]);
  f.elapse(5000);
  assert.equal(item.signal.aborted,true);
  assert.equal(f.current().aborted,true);
  assert.equal(f.states.at(-1),"consent_expired");
});
test("a late consent response cannot send text after withdrawal or switching calls",async()=>{
  let resolve;
  const f=fixture({read:(_input,n,lease)=>n===1?lease:new Promise(r=>{resolve=()=>r(lease);})});
  assert.equal(await f.start(),true);
  f.speak("Do not submit this.");
  await turn();
  f.controller.update({roomId:"meeting-B",epoch:"epoch-B",track:f.track,granted:true});
  resolve();
  await turn();
  assert.equal(f.current().aborted,true);
  assert.equal(f.texts.length,0);
});
test("changing calls while browser checks its language pack invalidates the start",async()=>{
  const f=fixture();
  let confirm;
  f.Recognition.available=()=>new Promise(r=>{confirm=r;});
  const starting=f.start();
  f.controller.update({roomId:"meeting-B",epoch:"epoch-B",track:f.track,granted:true});
  confirm("available");
  assert.equal(await starting,false);
  assert.equal(f.current(),undefined);
});
test("mute stops capture and never silently restarts",async()=>{
  const f=fixture();
  assert.equal(await f.start(),true);
  f.track.muted=true;
  f.track.dispatchEvent(new Event("mute"));
  assert.equal(f.current().aborted,true);
  f.track.muted=false;
  f.track.dispatchEvent(new Event("unmute"));
  assert.equal(f.current().aborted,true);
});

test("silent call refreshes early but a stalled renewal cannot outlive its old lease",async()=>{
  const f=fixture({read:(_input,n,lease)=>n===1?lease:new Promise(()=>{})});
  assert.equal(await f.start(),true);
  f.elapse(4000);
  assert.equal(f.current().aborted,undefined);
  f.elapse(5000);
  assert.equal(f.current().aborted,true);
  assert.equal(f.states.at(-1),"consent_expired");
});
