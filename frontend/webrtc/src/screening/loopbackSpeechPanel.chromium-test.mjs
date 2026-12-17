import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { rehearseSpeechPanel } from "./loopbackSpeechPanel.fixture.mjs";
import test from "node:test";
import { promisify } from "node:util";

const browser = process.env.VIDEOMEET_REVIEW_CHROMIUM;
test("review panel works through Chromium with synthetic responses", { skip: !browser }, async t => {
  const profile = await mkdtemp(join(tmpdir(),"vm-fictional-ui-"));
  const files = new Set(["loopbackSpeechPanel.fixture.mjs","loopbackSpeechPanel.mjs","loopbackSpeechReview.mjs","stagingSpeechBridge.mjs"]);
  const server = createServer(async (req,res) => {
    const requested = req.url?.slice(1);
    if (files.has(requested)) {
      res.setHeader("Content-Type","text/javascript; charset=utf-8");
      return res.end(await readFile(new URL(requested,import.meta.url)));
    }
    if (requested) { res.statusCode=404; return res.end(); }
    res.setHeader("Content-Type","text/html; charset=utf-8");
    res.end(`<!doctype html><html><head><title>Fictional review</title></head><body><main></main>
      <output id="result"></output><script type="module">
        import { rehearseSpeechPanel } from "/loopbackSpeechPanel.fixture.mjs";
        const outcome=document.querySelector("#result");
        try { outcome.textContent=await rehearseSpeechPanel(document.querySelector("main")); }
        catch(error){ outcome.textContent="FAIL: "+error.message; }
      </script></body></html>`);
  });
  t.after(async () => { server.closeAllConnections(); server.close(); await rm(profile,{recursive:true,force:true}); });
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  const { stdout } = await promisify(execFile)(browser, [
    "--headless","--disable-gpu","--disable-background-networking","--no-first-run",
    ...(process.env.VIDEOMEET_TEST_CHROMIUM_NO_SANDBOX === "1" ? ["--no-sandbox"] : []),
    "--user-data-dir="+profile,"--virtual-time-budget=2500","--dump-dom",
    "http://127.0.0.1:"+server.address().port+"/",
  ],{timeout:25_000});
  const result=stdout.match(/<output id="result">([^<]*)<\/output>/)?.[1];
  assert.equal(result,"FICTIONAL_UI_PASS");
});

const domModule=process.env.VIDEOMEET_REVIEW_JSDOM;
test("review panel honors consent and clears cited answers in a test DOM", {skip:!domModule}, async t=>{
  const {JSDOM}=await import(pathToFileURL(domModule).href);
  const dom=new JSDOM("<main></main>",{url:"http://127.0.0.1:8100"});
  t.after(()=>dom.window.close());
  assert.equal(await rehearseSpeechPanel(dom.window.document.querySelector("main")),"FICTIONAL_UI_PASS");
});
