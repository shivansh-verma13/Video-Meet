import test from 'node:test';
import assert from 'node:assert/strict';
import {startNotesExport} from './export-handoff.mjs';
const origin='https://notes.example.test', proof='a'.repeat(42);
const flush=()=>new Promise(done=>setImmediate(done));
function fixture(){
  const listeners=new Set(), opens=[], posts=[];
  const popup={closed:false,postMessage:(msg,target)=>posts.push({msg,target})};
  const w={open(...args){opens.push(args);return popup;},addEventListener(_,fn){listeners.add(fn);},removeEventListener(_,fn){listeners.delete(fn);}};
  const message=(data,orig=origin,source=popup)=>{for(const fn of listeners)fn({data,origin:orig,source});};
  return {w,popup,opens,posts,listeners,message};
}
test('no secret in URL, exact source and origin, transfer once, no save authorization',async()=>{
  const f=fixture(), calls=[];
  const run=startNotesExport({windowRef:f.w,notesOrigin:origin,proposalId:'moonbrief',createRequest:async args=>{calls.push(args);return {proof,consentUrl:origin+'/export/meeting',expiresAt:Date.now()+10000}}});
  assert.equal(f.opens[0][0],origin+'/export/meeting');
  await flush();
  assert.deepEqual(Object.keys(calls[0]).sort(),['proposalId','signal']);
  f.message({type:'notes-export:ready'},'https://different.example.test');
  f.message({type:'notes-export:ready'},origin,{});
  f.message({type:'notes-export:result',outcome:'saved'});
  assert.equal(f.posts.length,0);
  f.message({type:'notes-export:ready'});
  f.message({type:'notes-export:ready'});
  assert.deepEqual(f.posts,[{msg:{type:'notes-export:request',proof},target:origin}]);
  f.message({type:'notes-export:result',outcome:'declined'},'https://different.example.test');
  f.message({type:'notes-export:result',outcome:'saved'});
  assert.deepEqual(await run,{outcome:'saved'});
  assert.equal(f.listeners.size,0);
});
test('expiry/abort never transfers proof, popup blocked does not create a request',async()=>{
  const f=fixture();
  const expired=startNotesExport({windowRef:f.w,notesOrigin:origin,proposalId:'moonbrief',createRequest:async()=>({proof,consentUrl:origin+'/export/meeting',expiresAt:1})});
  f.message({type:'notes-export:ready'});
  assert.deepEqual(await expired,{outcome:'expired'});
  assert.deepEqual(f.posts,[]);
  const controller=new AbortController();
  const pending=startNotesExport({windowRef:f.w,notesOrigin:origin,proposalId:'moonbrief',signal:controller.signal,createRequest:async()=>({proof,consentUrl:origin+'/export/meeting',expiresAt:Date.now()+10000})});
  controller.abort();
  assert.deepEqual(await pending,{outcome:'declined'});
  const blocked=await startNotesExport({windowRef:{open:()=>null},notesOrigin:origin,proposalId:'moonbrief',createRequest:()=>assert.fail('created request without window')});
  assert.deepEqual(blocked,{outcome:'popup-blocked'});
});
