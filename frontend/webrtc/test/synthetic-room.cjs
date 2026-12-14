/* Run from frontend/webrtc.
 * Ready locally: installed paired backend dependencies and Playwright Chromium.
 * Build: REACT_APP_SIGNALING_URL=http://127.0.0.1:5055 npm run build
 * Run: VIDEOMEET_BACKEND=/path/to/paired/backend node test/synthetic-room.cjs
 * Optional: PLAYWRIGHT_MODULE=/path/to/playwright, CHROMIUM_EXECUTABLE=/path/to/browser.
 * Loopback only: three separate browser contexts, fake devices, no STUN/TURN.
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createServer } = require("node:http");
const { pathToFileURL } = require("node:url");
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
if (!process.env.VIDEOMEET_BACKEND) throw Error("Set VIDEOMEET_BACKEND to the paired backend checkout");
const backend = path.resolve(process.env.VIDEOMEET_BACKEND);
const { Server } = require(path.join(backend, "node_modules/socket.io"));
const build = path.resolve(process.env.VIDEOMEET_BUILD || "build");
(async()=>{
 const { registerCallSignaling } = await import(pathToFileURL(path.join(backend, "signaling.js")));
 const server = createServer((req, res) => {
  const file = path.join(build, req.url === "/" ? "index.html" : req.url);
  if (!file.startsWith(build+path.sep) || !fs.existsSync(file)) {res.writeHead(404).end();return;}
  const type={".html":"text/html",".js":"application/javascript",".css":"text/css",".png":"image/png",".svg":"image/svg+xml"};
  res.setHeader("content-type",type[path.extname(file)]||"application/octet-stream");
  fs.createReadStream(file).pipe(res);
 });
 const io = new Server(server);
 registerCallSignaling(io);
 const ids=[]; const pageErrors=[];
 io.on("connection", s=>ids.push(s.id));
 await new Promise(r=>server.listen(5055,"127.0.0.1",r));
 let browser;
 try {
  const bin = process.env.CHROMIUM_EXECUTABLE;
  browser = await chromium.launch({executablePath: bin, headless:true,args:["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream","--autoplay-policy=no-user-gesture-required","--disable-dev-shm-usage","--disable-background-networking","--allow-loopback-in-peer-connection","--disable-features=WebRtcHideLocalIpsWithMdns"]});
  async function pageFor(name) {
   const context=await browser.newContext({permissions:["camera","microphone"]});
   await context.route("**/*",r=>new URL(r.request().url()).hostname==="127.0.0.1"?r.continue():r.abort());
   await context.addInitScript(()=>{
     const Native=window.RTCPeerConnection;
     window.RTCPeerConnection=class extends Native {constructor(config){super({...config,iceServers:[]}); window.rtc=this; }};
   });
   const page=await context.newPage();
   page.on("pageerror",e=>{pageErrors.push(e.message);console.log("PAGE ERROR",name,e.message);});
   page.on("console",m=>{if(m.type()==="error")console.log("CONSOLE",name,m.text());});
   
   const expected=ids.length+1;
   await page.goto("http://127.0.0.1:5055/");
   await page.getByPlaceholder("Enter your name").fill(name);
   await page.waitForFunction(()=>document.querySelector("video")?.videoWidth > 0);
   await new Promise((resolve,reject)=>{const t=setInterval(()=>{if(ids.length>=expected){clearInterval(t);clearTimeout(timeout);resolve();}},50);const timeout=setTimeout(()=>{clearInterval(t);reject(Error("Socket not connected"))},5000);});
   return {page,context,id:ids[expected-1]};
  }
  const alpha=await pageFor("Fictional Alpha");
  const beta=await pageFor("Fictional Beta");
  const third=await pageFor("Fictional Third");
  const calls=async (from,to)=>{
   await from.page.getByPlaceholder("ID to Call").fill(to.id);
   await from.page.getByRole("button",{name:"Call",exact:true}).click();
   try { await to.page.getByRole("button",{name:"Answer",exact:true}).click({timeout:12000}); } catch (e) { console.log(await from.page.evaluate(()=>({url:location.href,rtc:window.rtc?.localDescription?.type,videos:[...document.querySelectorAll("video")].map(v=>({width:v.videoWidth,tracks:v.srcObject?.getTracks().map(t=>t.kind)})),uuid:typeof crypto.randomUUID}))); throw e; }
   for(const p of [from.page,to.page]) {
    await p.getByRole("button",{name:"Hang Up",exact:true}).waitFor();
    await p.waitForFunction(()=>{const remote=document.querySelectorAll("video")[1]; const tracks=remote?.srcObject?.getTracks()??[];return remote?.videoWidth>0 && tracks.some(t=>t.kind==="audio"&&t.readyState==="live") && tracks.some(t=>t.kind==="video"&&t.readyState==="live");});
   }
  };
  const navigation=[0,0];
  [alpha,beta].forEach(({page},i)=>page.on("framenavigated",f=>{if(f===page.mainFrame())navigation[i]++;}));
  await calls(alpha,beta);
  console.log("PASS first call: synthetic audio/video track and video frames in both browser contexts");
  await third.context.close();
  await new Promise((resolve,reject)=>{const t=setInterval(()=>{if(!io.sockets.sockets.has(third.id)){clearInterval(t);clearTimeout(timeout);resolve();}},50);const timeout=setTimeout(()=>{clearInterval(t);reject(Error("Unrelated socket did not close"))},8000);});
  for(const {page} of [alpha,beta]){
   assert.equal(await page.getByRole("button",{name:"Hang Up",exact:true}).count(),1);
   const time=await page.locator("video").nth(1).evaluate(v=>v.currentTime);
   await page.waitForFunction(t=>document.querySelectorAll("video")[1]?.currentTime>t+0.2,time);
  }
  console.log("PASS third browser disconnect: both peers stay in call and remote playback advances");
  await beta.page.getByRole("button",{name:"Hang Up",exact:true}).click();
  for(const {page} of [alpha,beta]){
   await page.getByRole("button",{name:"Call",exact:true}).waitFor();
   assert.equal(await page.locator("video").count(),1);
  }
  await calls(beta,alpha);
  await alpha.page.getByRole("button",{name:"Hang Up",exact:true}).click();
  for(const {page} of [alpha,beta])await page.getByRole("button",{name:"Call",exact:true}).waitFor();
  assert.deepEqual(navigation,[0,0]);assert.ok(io.sockets.sockets.has(alpha.id));assert.ok(io.sockets.sockets.has(beta.id));
  await new Promise(r=>setTimeout(r,300)); assert.deepEqual(pageErrors,[]); console.log("PASS zero uncaught browser errors"); console.log("PASS reverse redial: media resumes and either participant can hang up, no page reload and same socket IDs");
 } finally {await browser?.close(); await io.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
