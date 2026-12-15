# VideoMeet dependency review

| Role | Decision |
| --- | --- |
| React 18.2.0, React Router 6.22.2 | Keep through the call reliability baseline. Avoid a React/router major upgrade in the same change. |
| Socket.IO client and server | Pin both to 4.8.4. Install from each repository's lockfile; do not reuse a previously vendored backend dependency tree. |
| simple-peer 9.11.1 | This is the published current release. Keep for the baseline and compare with native WebRTC only if evidence points to the wrapper. |
| react-scripts 5.0.1 | Migrate Create React App to Vite in a separate change. Retain the approved routes, lazy call screen, asset URLs and test coverage. |
| MUI 5, Emotion 11, Tailwind 3 | Keep the approved visual system and avoid redesign or design-library churn while verifying the release. |

Socket.IO carries invitations, answers and hang-up events. The browser's WebRTC
connection carries audio and video. An updated socket library cannot establish a
relay path on its own. The private media test should verify selected TURN
candidates, increasing received audio packets and decoded video frames, and
actual playback on both peers, then hang up and redial without refreshing.
Use temporary relay credentials only outside the source tree; run with fictional
media and do not record camera, microphone, or secrets.

The production gate is a repeat call across Wi-Fi and mobile data, not a local
test or a reachability check. Preserve separate sign-in and optional Notes export;
don't present fixture-based recaps as working live transcription.

## Vite compatibility build

On Node 24, use `npm ci`, then `npm run build:vite` and
`npm run preview:vite` to serve the result locally. The proof-of-concept
writes `vite-build/` and does not change the existing `npm run build`,
Jest tests, or the CRA-based offline review exporter. Host configuration
and production deployment are unchanged.

This is not the full Create React App removal. First migrate the Jest
suite and offline preview exporter (it consumes webpack's output format),
then verify direct navigation to the app routes on the target host before
switching the default build command.
