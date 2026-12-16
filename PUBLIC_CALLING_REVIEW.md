# Public calling review only, default off

This candidate is isolated from the production release. Only the exact
`https://videomeeet.netlify.app` account app can show the limited calling
pilot, and only with both the explicit Vite review flag
`VITE_VIDEOMEET_NETLIFY_CALLING=true` and the exact backend call-mode contract.
The existing signup and sample path are independent. Do not enable the flag,
merge, publish an enabled build, or start real TURN before review.

Two exact signed Netlify POST rewrites lead only to Render's verified lease and
socket-ticket actions. The browser asks for the relay after Start; it asks for
the one-use ticket after the relay is ready. Socket.IO sends the proof solely in
its CONNECT packet over a direct WebSocket, without query credentials, cookies
for authentication, polling, or automatic reconnect. Camera/microphone are
requested after admission and stop on disconnect, leaving setup, or lease expiry.

Review commands:
- `cd frontend/webrtc && CI=true npm test -- --watchAll=false --runInBand`
- Verify signed-Netlify production-shaped builds with
  `VITE_VIDEOMEET_NETLIFY_CALLING=false` then `true`; only the latter should have
  the pilot metadata.
- Run the paired backend fixture with `VIDEOMEET_LOCAL_FRONTEND_CALL_CLIENT`
  pointing to this branch's `frontend/webrtc/src/live/public-call-client.js`.
  It uses loopback transport and fictional data, never the hosted endpoints.

The hosted signed forwarding, browser microphone/camera behavior across a
genuine two-device call, bidirectional audio/video, redial, and cutoff of an
already active relay remain unverified. Validate them in an explicitly approved
private window on an isolated Free/no-card provider scope before opening any
public calls. Keep the launch flag off and do not change account rollout meanwhile.
