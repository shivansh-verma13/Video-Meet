import assert from "node:assert/strict";
import test from "node:test";
import { createLoopbackSpeechReview } from "./loopbackSpeechReview.mjs";
const options = { explicitlyFictional: true, browserOrigin: "http://127.0.0.1:8100", uuid: () => "stream" };
const initial = { roomId:"review-room", epoch:"first", fictional:true, granted:false, consented:false };
const reply = value => ({ ok:true, json:async()=>value });

test("local review stays off for every non-loopback origin", () => {
  for (const browserOrigin of ["http://localhost:8100","http://127.0.0.2:8100",
    "http://127.0.0.1.example.org:8100","https://127.0.0.1:8100","http://127.0.0.1:8100/"]) {
    assert.equal(createLoopbackSpeechReview({ ...options,browserOrigin }),null);
  }
  assert.equal(createLoopbackSpeechReview({ ...options,explicitlyFictional:false }),null);
});

test("only server-confirmed unanimous consent makes speech and Q&A available", async () => {
  const calls=[];
  let result=initial;
  const review=createLoopbackSpeechReview({ ...options,async fetcher(path,request) {
    calls.push([path,JSON.parse(request.body)]);
    assert.equal(request.credentials,"same-origin");
    assert.equal(request.cache,"no-store");
    return reply(result);
  }});
  assert.equal(review.openSpeech(),null);
  assert.deepEqual(await review.refresh(),initial);
  result={...initial,granted:true};
  assert.equal((await review.setConsent(true,initial)).granted,true);
  assert.equal(review.openAnswer(),null);
  result={...result,consented:true};
  assert.equal((await review.refresh()).consented,true);
  const stream=review.openSpeech();
  assert.ok(stream);
  assert.equal(await review.setConsent(false,{...initial,epoch:"stale"}),null);
  result={...initial,epoch:"next"};
  assert.deepEqual(await review.setConsent(false,initial),result);
  assert.equal(review.openAnswer(),null);
  assert.equal(await stream.onSegment({ epoch:initial.epoch, ordinal:0, text:"Synthetic" }),false);
  assert.deepEqual(calls.map(([route,body])=>[route.split("/").pop(),body]),[
    ["scope",{}],["consent",{roomId:initial.roomId,epoch:"first",granted:true}],
    ["scope",{}],["consent",{roomId:initial.roomId,epoch:"first",granted:false}],
  ]);
});

test("a delayed scope response cannot restore access after invalidation", async () => {
  let finish;
  const review=createLoopbackSpeechReview({ ...options,fetcher:async()=>new Promise(resolve=>{finish=resolve;}) });
  const pending=review.refresh();
  review.invalidate();
  finish(reply({...initial,granted:true,consented:true}));
  assert.equal(await pending,null);
  assert.equal(review.current(),null);
  review.close();
  assert.equal(await review.refresh(),null);
});
