import { mountLoopbackSpeechPanel } from "./loopbackSpeechPanel.mjs";

export async function rehearseSpeechPanel(root) {
  const wait=()=>new Promise(r=>setTimeout(r,0));
  const check=(condition,message)=>{if(!condition) throw Error(message)};
  let state={roomId:"fictional",epoch:"initial",fictional:true,granted:false,consented:false};
  const calls=[];
  const panel=mountLoopbackSpeechPanel(root,{explicitlyFictional:true,browserOrigin:root.ownerDocument.location.origin,fetcher:async(path,request)=>{
    const endpoint=path.split("/").pop(), body=JSON.parse(request.body);
    calls.push(endpoint);
    let data=state;
    if(endpoint==="consent"){
      check(body.roomId===state.roomId&&body.epoch===state.epoch,"wrong consent scope");
      state=body.granted ? {...state,granted:true} :
        {...state,epoch:"withdrawn",granted:false,consented:false};
      data=state;
    }
    if(endpoint==="segments"){
      check(state.consented&&body.text==="The fictional launch moves to Thursday.","wrong fictional data");
      data={revision:4,segmentId:"example-segment"};
    }
    if(endpoint==="answer"){
      check(body.revision===4,"wrong revision");
      data={status:"cited_excerpts",saved:false,requiresApprovalForActions:true,actions:[],
        body:[{kind:"transcript_quote",text:"The fictional launch moves to Thursday.",evidenceIds:["e"]}],
        evidence:[{evidenceId:"e",ref:{type:"meetingSegment",meetingId:state.roomId,
          generation:state.epoch,revision:4,segmentId:"example-segment"}}]};
    }
    return new Response(JSON.stringify(data));
  }});
  const [consent,refresh,add,ask]=root.querySelectorAll("button");
  check(add.disabled&&ask.disabled,"transcript enabled at startup");
  refresh.click(); await wait();
  consent.click(); await wait();
  check(add.disabled&&root.textContent.includes("Waiting for the other participant"),"single grant enabled transcript");
  state={...state,consented:true};
  refresh.click(); await wait();
  add.click(); await wait();
  check(!ask.disabled,"question unavailable");
  ask.click(); await wait();
  check(root.querySelector("blockquote")?.textContent.includes("Thursday"),"missing excerpt");
  check(root.querySelector("figcaption")?.textContent.includes("revision 4"),"missing citation");
  consent.click(); await wait();
  check(!root.querySelector("blockquote")&&ask.disabled&&add.disabled,"transcript survived withdrawal");
  check(calls.join(",")==="scope,consent,scope,scope,segments,scope,answer,consent","unexpected requests");
  panel.close();
  check(!root.querySelector("section"),"panel not disposed");
  return "FICTIONAL_UI_PASS";
}
