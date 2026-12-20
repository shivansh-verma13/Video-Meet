import React from "react";
import {createRoot} from "react-dom/client";
import {MemoryRouter} from "react-router-dom";
import ScreeningLiveCall from "../src/live/ScreeningLiveCall.jsx";
import {createPublicCaptionCapture} from "../src/live/public-caption-capture.mjs";
import {createPublicMeetingAIClient} from "../src/live/public-meeting-ai-client.mjs";
import {PublicMeetingHistory} from "../src/screening/PublicMeetingHistory.jsx";
import {createPublicMeetingHistoryClient} from "../src/screening/public-meeting-history-client.mjs";
import "../src/index.css";
import "../src/screening/screening.css";

const runtime={
  client:createPublicMeetingAIClient(),
  createCapture:new URLSearchParams(location.search).has("real")?createPublicCaptionCapture:function({onSegment,isGranted}){
    let timer;
    return {
      async start({track}){
        if(track.kind!=="audio"||!isGranted())return false;
        if(location.search==="?host")timer=setTimeout(()=>{
          if(isGranted())onSegment({text:"Do not send the signed copy before Tuesday."});
        },150);
        return true;
      },
      cancel(){clearTimeout(timer);},
    };
  },
};
const consent=signal=>({method:"POST",headers:{"X-VideoMeet-Live-Consent":"yes"},signal});
async function post(path,signal){
  const r=await fetch(path,consent(signal));
  if(!r.ok)throw Error("Fixture admission unavailable");
  return r.json();
}
createRoot(document.querySelector("#root")).render(<MemoryRouter><main className="sr-shell">{location.search==="?workspace"?<PublicMeetingHistory client={createPublicMeetingHistoryClient()}/>:<ScreeningLiveCall
  signalingUrl={location.origin}
  prepareRelay={signal=>post("/videomeet/relay",signal)}
  getSocketTicket={async signal=>(await post("/videomeet/socket-ticket",signal)).ticket}
  publicCaptionRuntime={runtime}
/>}</main></MemoryRouter>);
