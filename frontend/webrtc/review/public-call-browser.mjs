import assert from "node:assert/strict";
import {createHash,createHmac} from "node:crypto";
import {createServer,request} from "node:http";
import {createConnection} from "node:net";
import {once} from "node:events";
import {readFile} from "node:fs/promises";
import {dirname,join} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
import {resolve} from "node:path";
const required=name=>{
  const value=process.env[name];
  if(!value)throw Error("Missing "+name);
  return value;
};
const {chromium}=await import(pathToFileURL(required("PLAYWRIGHT_ENTRY")));
const backendRoot=required("VIDEOMEET_REVIEW_BACKEND");
const load=path=>import(pathToFileURL(resolve(backendRoot,path)));
const {createVideoMeetServer}=await load("server.js");
const {createPublicReviewedHistory}=await load("meeting-ai/public-reviewed-history.mjs");
const {MongoClient}=await load("node_modules/mongodb/lib/index.js");
if(!/^mongodb:\/\/127\.0\.0\.1:\d+$/.test(required("VIDEOMEET_REVIEW_MONGO")))
  throw Error("Use a disposable local-only MongoDB.");
const mongo=await new MongoClient(required("VIDEOMEET_REVIEW_MONGO"),{serverSelectionTimeoutMS:2000}).connect();
const db=mongo.db("fictional_public_browser_"+Math.random().toString(36).slice(2,14));
const history=createPublicReviewedHistory({enabled:true,collection:db.collection("reviewed")});
await history.ensureIndexes();

if(!/^\s*lo:/m.test(await readFile("/proc/net/dev","utf8"))||
    (await readFile("/proc/net/dev","utf8")).trimEnd().split("\n").length!==3)throw Error("Use a loopback-only sandbox.");
const dir=join(dirname(fileURLToPath(import.meta.url)),"../fixture-build");
const canonical="https://videomeeet.netlify.app";
const siteId="00000000-0000-4000-8000-000000000001";
const secret="loopback-fixture-signer-not-used-by-any-website";
const token=[ "a".repeat(64), "b".repeat(64), "c".repeat(64) ];
const hash=x=>createHash("sha256").update(x).digest("hex");
const users=new Map(token.map((t,i)=>[hash(t),{id:"fixture-user-"+i,username:"Fictional user "+i}]));
const expiresAt=Date.now()+180000;
const leases=new Set(), tickets=new Map();
const pilot={
  isAvailable:()=>true,
  checkout:async (user,{consented})=>{
    if(!user||!consented)return {status:403,code:"forbidden"};
    leases.add(user.id);
    return {status:200,config:{iceServers:[{urls:"turn:127.0.0.1:44790?transport=udp",username:"fixture-call",credential:"fictional-only"}],iceTransportPolicy:"relay"},expiresAt};
  },
  canSignal:id=>leases.has(id),
  activeLeaseExpiresAt:id=>leases.has(id)?expiresAt:null,
  ticketStore:{
    async replace(entry){tickets.set(entry.ticketHash,entry);},
    async take(key,time) {const found=tickets.get(key);tickets.delete(key);return found?.expiresAt>time?found:null;},
  },
};
const reserve=createServer().listen(0,"127.0.0.1");await once(reserve,"listening");
const port=reserve.address().port;
await new Promise(r=>reserve.close(r));
const target="127.0.0.1:"+port;
const authStore={session:async key=>users.get(key)??null,close:async()=>{}};
const backend=createVideoMeetServer({
  auth:{secure:true,origin:"https://"+target,mongoMode:"public"},
  netlifyProxy:{origin:canonical,signedSiteUrl:canonical,upstreamHost:target,siteId,secret},
},{authStore,netlifyCallPilot:pilot,publicMeetingLive:{enabled:true,history},publicMeetingPrep:{enabled:true,tenantId:"public-videomeet",ledger:history,available:()=>true}});
backend.server.listen(port,"127.0.0.1");await once(backend.server,"listening");

const jwt=()=>{
  const part=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
  const value=part({alg:"HS256"})+"."+part({iss:"netlify",netlify_id:siteId,deploy_context:"production",
    site_url:canonical,exp:Math.floor(Date.now()/1000)+30});
  return value+"."+createHmac("sha256",secret).update(value).digest("base64url");
};
const front=createServer(async(req,res)=>{
  const path=new URL(req.url,"http://localhost").pathname;
  if(/^\/(?:videomeet\/(?:relay|socket-ticket)|meeting-ai\/(?:call(?:-consent|-speech|-keep)?|history(?:-revoke)?|speech\/retained-answer))$/.test(path)){
    const cookie=req.headers.cookie?.match(/(?:^|; )fixture=([01])(?:;|$)/);
    if(!cookie)return res.writeHead(401).end();
    const proxy=request({host:"127.0.0.1",port,path:"/netlify"+path,method:req.method,headers:{...req.headers,
      host:target,origin:canonical,"sec-fetch-site":"same-origin","x-nf-sign":jwt(),cookie:"__Host-videomeet_session="+token[Number(cookie[1])],
    }},out=>{res.writeHead(out.statusCode,out.headers);out.pipe(res);});
    proxy.on("error",()=>res.writeHead(502).end());req.pipe(proxy);return;
  }
  if(path!=="/review/call-fixture.html"&&!/^\/assets\/[\w.-]+$/.test(path)&&!/^\/caption-model\/vosk-model-small-en-us-0\.15\/(?:manifest\.json|part-[0-4]\.bin)$/.test(path))return res.writeHead(404).end();
  try{
    const file=await readFile(join(dir,path));
    res.writeHead(200,{"Content-Type":path.endsWith(".js")?"application/javascript":path.endsWith(".css")?"text/css":path.endsWith(".json")?"application/json":path.endsWith(".bin")?"application/octet-stream":"text/html"});
    res.end(file);
  }catch{res.writeHead(404).end();}
});
front.on("upgrade",(req,sock,head)=>{
  assert.match(req.url,/^\/socket\.io\/\?/);
  const up=createConnection({host:"127.0.0.1",port},()=>{
    const headers={...req.headers,host:target,origin:canonical};delete headers.cookie;
    up.write("GET "+req.url+" HTTP/1.1\r\n"+Object.entries(headers).map(([k,v])=>k+": "+v).join("\r\n")+"\r\n\r\n");
    if(head.length)up.write(head);
    up.pipe(sock).pipe(up);
  });
  up.on("error",()=>sock.destroy());sock.on("error",()=>up.destroy());
  up.on("close",()=>sock.destroy());sock.on("close",()=>up.destroy());
});
front.listen(0,"127.0.0.1");await once(front,"listening");
const origin="http://127.0.0.1:"+front.address().port;
const chrome=await chromium.launch({executablePath:required("CHROME_BIN"),
  args:[...(process.env.CAPTION_WAV?["--use-file-for-fake-audio-capture="+process.env.CAPTION_WAV]:[]),"--allow-loopback-in-peer-connection","--use-fake-ui-for-media-stream","--use-fake-device-for-media-stream","--disable-features=WebRtcHideLocalIpsWithMdns"]});
try{
  const errors=[];
  const pages=await Promise.all([0,1,2].map(async i=>{
    const ctx=await chrome.newContext({permissions:["camera","microphone"],serviceWorkers:"block"});
    await ctx.route("**/*",route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    await ctx.addCookies([{name:"fixture",value:String(i),url:origin}]);
    const p=await ctx.newPage();p.setDefaultTimeout(12000);
    p.on("pageerror",e=>errors.push(e.message));
    if(i===2)return p;
    await p.goto(origin+"/review/call-fixture.html"+(process.env.CAPTION_WAV?(i?"?real":"?host&real"):(!i?"?host":"")));
    await p.getByRole("button",{name:"Start camera and microphone"}).click();
    await p.getByLabel("My call ID").waitFor();
    await p.getByText("Ready to call.",{exact:true}).waitFor();
    return p;
  }));
  const [a,b,outsider]=pages;
  assert.equal(await a.getByRole("button",{name:"Captions",exact:true}).count(),0);
  await a.getByLabel("Participant call ID").fill(await b.getByLabel("My call ID").inputValue());
  await a.getByRole("button",{name:"Call participant"}).click();
  try{await b.getByRole("button",{name:"Answer call"}).click();}catch(e){console.log("A",await a.locator("main").innerText(),"B",await b.locator("main").innerText(),errors);throw e;}
  for(const p of [a,b])await p.getByText("Call connected.",{exact:true}).waitFor();
  console.log("Two Chromium participants exchanged real synthetic WebRTC video");
  await a.getByRole("button",{name:"Captions",exact:true}).click();
  await a.getByText("Waiting for the other participant to allow captions.").waitFor();
  assert.equal(await a.getByText("You · unconfirmed",{exact:true}).count(),0);
  await b.getByRole("button",{name:"Captions",exact:true}).click();
  await a.getByText("You · unconfirmed",{exact:true}).waitFor();
  for(const p of [a,b])await p.getByRole("button",{name:"Transcript",exact:true}).click();
  await b.getByLabel("Ask about the call").fill("When should we send the signed copy?");
  await b.getByRole("button",{name:"Ask transcript"}).click();
  await b.getByText("The shared transcript doesn’t answer that yet.").waitFor();
  await a.getByLabel("Check what you said").fill("Do not send the signed copy before Friday.");
  await a.getByRole("button",{name:"Confirm and share line"}).click();
  await a.getByRole("list",{name:"Shared confirmed lines"}).getByText("Do not send the signed copy before Friday.").waitFor();
  await b.getByRole("button",{name:"Ask transcript"}).click();
  await b.getByText("Confirmed transcript · 1").waitFor();
  await b.locator("blockquote").getByText("Do not send the signed copy before Friday.",{exact:false}).waitFor();
  assert.equal(await b.getByText(/before Tuesday/).count(),0);
  await a.getByRole("button",{name:"Turn off captions"}).click();
  await b.getByText("Turn on captions to review and share your own lines.",{exact:false}).waitFor();
  assert.equal(await b.getByText(/before Friday/).count(),0);
  await b.getByRole("button",{name:"Hang up"}).click();
  await a.getByRole("button",{name:"Call participant"}).waitFor();
  const records=db.collection("reviewed");
  assert.equal(await records.countDocuments({}),0);
  await a.getByLabel("Participant call ID").fill(await b.getByLabel("My call ID").inputValue());
  await a.getByRole("button",{name:"Call participant"}).click();
  await b.getByRole("button",{name:"Answer call"}).click();
  for(const p of [a,b])await p.getByText("Call connected.",{exact:true}).waitFor();
  for(const p of [a,b])await p.getByRole("button",{name:"Captions",exact:true}).click();
  await a.getByText("You · unconfirmed",{exact:true}).waitFor();
  for(const p of [a,b])await p.getByRole("button",{name:"Transcript",exact:true}).click();
  await a.getByLabel("Check what you said").fill("Do not send the signed copy before Friday.");
  await a.getByRole("button",{name:"Confirm and share line"}).click();
  for(const p of [a,b])await p.getByRole("button",{name:"Keep confirmed lines"}).click();
  await b.getByText("Both people approved.",{exact:false}).waitFor();
  await a.getByRole("button",{name:"Hang up"}).click();
  await b.getByRole("button",{name:"Call participant"}).waitFor();
  for(let i=0;i<30&&!(await records.countDocuments({}));i++) await new Promise(r=>setTimeout(r,50));
  assert.equal(await records.countDocuments({state:"retained"}),1);
  await outsider.goto(origin+"/review/call-fixture.html?workspace");
  await outsider.getByText("No saved recaps yet.").waitFor();
  for(const p of [a,b]){
    await p.goto(origin+"/review/call-fixture.html?workspace");
    await p.getByRole("heading",{name:"Latest saved recap"}).waitFor();
    await p.getByText("Do not send the signed copy before Friday.").waitFor();
  }
  await b.reload();
  await b.getByRole("heading",{name:"Latest saved recap"}).waitFor();
  await b.getByLabel("Ask about a saved meeting").fill("When should we send the signed copy?");
  await b.getByRole("button",{name:"Find confirmed lines"}).click();
  await b.getByText("Saved transcript · 1").waitFor();
  await b.getByRole("button",{name:"Remove saved recap"}).click();
  await b.getByRole("button",{name:"Remove for both"}).click();
  await b.getByText("No saved recaps yet.").waitFor();
  await a.reload();
  await a.getByRole("status").filter({hasText:"Loading saved recap…"}).waitFor({state:"hidden"});
  await a.getByText("No saved recaps yet.").waitFor();
  const tombstone=await records.findOne({});
  assert.equal(tombstone.state,"revoked");assert.equal("segments" in tombstone,false);
  assert.deepEqual(errors,[]);
  console.log("PASS: saved recap persisted only with both approvals, reopened after reload, withheld from outsider, cited in prep, and erased on withdrawal after the call.");
  console.log("PASS: consent → provisional caption → speaker correction → peer cited answer → withdrawal → hang-up");
}finally{
  await chrome.close();
  await backend.close();
  await db.dropDatabase();
  await mongo.close();
  await new Promise(r=>front.close(r));
}
