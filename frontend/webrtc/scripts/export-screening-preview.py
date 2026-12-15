"""Package the existing React build as an offline design-review HTML file."""
import argparse
import base64
import json
import re
from pathlib import Path

parser = argparse.ArgumentParser()
parser.add_argument("build", type=Path)
parser.add_argument("output", type=Path)
args = parser.parse_args()
index = (args.build / "index.html").read_text()
js = re.findall(r'<script[^>]+src="(/static/js/main\.[^"]+)"[^>]*></script>', index)
css = re.findall(r'<link[^>]+href="([^"]+\.css)"[^>]*>', index)
assert len(js) == 1 and css, "Unexpected CRA entrypoint"
script = (args.build / js[0].lstrip("/")).read_text()
assets = list((args.build / "static/media").glob("sample-maya.*.webp"))
assert len(assets) == 1, "Sample artwork must be included"
asset = assets[0]
script, count = re.subn(
    r'[A-Za-z_$][\w$]*\.p\+"static/media/' + re.escape(asset.name) + '"',
    '"data:image/webp;base64,' + base64.b64encode(asset.read_bytes()).decode() + '"',
    script,
)
assert count == 1, "Unable to inline the approved sample still"
style = "\n".join((args.build / path.lstrip("/")).read_text() for path in css)
inner = """<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="screening-offline-preview" content="true">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'">
<title>Screening Room: sample flow</title>""" + "<style>" + style + '</style><div id="root"></div><script>' + script.replace("</script", "<\\/script") + "</script>"
encoded = json.dumps(base64.b64encode(inner.encode()).decode())
args.output.parent.mkdir(parents=True, exist_ok=True)
args.output.write_text("""<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>VideoMeet Screening Room · desktop and mobile preview</title>
<style>
body{margin:0;background:#282b2e;color:#f4f1e9;font:15px system-ui}
header{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;padding:8px 14px;background:#181c20}
button{border:1px solid #737f89;border-radius:5px;background:#20272d;color:inherit;padding:.5rem .7rem;min-height:40px;cursor:pointer}
button[aria-pressed=true]{border-color:#ffbe78;color:#ffbe78}button:focus-visible{outline:2px solid #ffbe78;outline-offset:2px}
iframe{display:block;border:0;width:100%;height:calc(100dvh - 56px);margin:auto;background:#101316}
iframe.mobile{width:min(100%,390px)}
</style>
<header><strong>Screening Room · interactive preview</strong><div>
<button type="button" aria-pressed="true" id="desktop">Desktop</button>
<button type="button" aria-pressed="false" id="mobile">Mobile · 390 px</button>
</div></header>
<iframe title="VideoMeet Screening Room" id="preview"></iframe>
<script>
const frame=document.getElementById('preview');
const desktop=document.getElementById('desktop'),mobile=document.getElementById('mobile');
function switchWidth(isMobile){
 frame.classList.toggle('mobile',isMobile);
 desktop.setAttribute('aria-pressed',String(!isMobile));
 mobile.setAttribute('aria-pressed',String(isMobile));
}
desktop.onclick=()=>switchWidth(false);
mobile.onclick=()=>switchWidth(true);
frame.srcdoc=new TextDecoder().decode(Uint8Array.from(atob(""" + encoded + """),c=>c.charCodeAt(0)));
</script></html>""")
