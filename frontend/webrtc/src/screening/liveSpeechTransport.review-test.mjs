import test from "node:test";
import assert from "node:assert/strict";
import {createLiveSpeechTransport} from "./liveSpeechTransport.mjs";
const origin="https://videomeet-ai-staging.onrender.com";
const config={mode:"product",meetingAI:{deployment:"private-staging",liveSpeech:"consented-local-v1"}};
const scope={roomId:"room",epoch:"epoch"};
const response=v=>new Response(JSON.stringify(v),{headers:{"Content-Type":"application/json"}});

test("clone, demo and normal production configs cannot open local-transcript transport",()=>{
  assert.equal(createLiveSpeechTransport({origin:"https://videomeeet.netlify.app",config}),null);
  assert.equal(createLiveSpeechTransport({origin,config:{...config,mode:"sample"}}),null);
  assert.equal(createLiveSpeechTransport({origin,config:{...config,meetingAI:{deployment:"private-staging"}}}),null);
});
test("consent checks and text submits only transmit reviewed fields, never media or account IDs",async()=>{
  const requests=[];
  let payload={...scope,granted:true,allParticipants:true,expiresAt:5000};
  const api=createLiveSpeechTransport({origin,config,fetcher:async(path,init)=>{
    requests.push([path,init]); return response(payload);
  }});
  assert.ok(await api.readConsent(scope));
  assert.equal(await api.readConsent({...scope,epoch:"old"}),null);
  payload={accepted:true,revision:1};
  assert.equal(await api.publishText({...scope,streamId:"track",ordinal:0,text:"Synthetic",audio:"no",accountId:"no"}),true);
  const [path,last]=requests.at(-1);
  assert.equal(path,"/meeting-ai/live-speech/segments");
  assert.equal(last.credentials,"same-origin");
  assert.equal(last.cache,"no-store");
  assert.equal(last.redirect,"error");
  assert.deepEqual(JSON.parse(last.body),{...scope,streamId:"track",ordinal:0,text:"Synthetic"});
  assert.equal(await api.publishText({...scope,streamId:"track",ordinal:1,text:"Synthetic",signal:AbortSignal.abort()}),false);
  assert.equal(requests.length,3);
});
