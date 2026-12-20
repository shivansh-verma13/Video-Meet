# Caption runtime licenses

VideoMeet uses the Apache-2.0 licensed vosk-browser 0.0.8 package
(https://www.npmjs.com/package/vosk-browser/v/0.0.8) and its included WASM
worker. Its original third-party NOTICE and Apache license are reproduced here
from upstream release v0.0.8:
https://github.com/ccoreilly/vosk-browser/tree/v0.0.8

The Apache-2.0 licensed Vosk small English US model (vosk-model-small-en-us-0.15)
is distributed by Alpha Cephei. It is repackaged without changing model files,
using the upstream ZIP with SHA-256
30f26242c4eb449f948e42cb302dd7a686cb29a3423a8367f99ff41780942498.
Model source and license: https://alphacephei.com/vosk/models

The browser runtime uses the already-approved outbound audio track provided
by the call. It performs recognition locally and only the explicitly confirmed
text is submitted by the existing meeting client.
