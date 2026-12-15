# VideoMeet first-call video and layout review

## What we observed

In the invite-only hosted test, the first call reached both devices but the user reported black camera views. A later call showed the laptop's remote video element had nonzero dimensions and its playback clock was advancing. That observation establishes playback activity, not that the actual camera image was visible on both devices. The issue predates the iPhone test. Treat a clean first call as a release gate.

## Implementation

- One participant stage with a small local preview inset. Controls stay under the stage, and the call-ID panel moves below them at phone widths. The live route does not show the design-review navigation.
- Track transport connectivity separately from the first presented remote video frame. Prefer the browser's video frame callback, with a playback clock fallback where unavailable. Ignore callbacks belonging to an earlier stream. Keep the media deadline active until both transport and video presentation are confirmed.
- Do not auto-classify live video by luminance: a dark room or a deliberately disabled camera may legitimately produce dark pixels. Luminance assertions were used only with known synthetic lab media.

## Library decision

Keep simple-peer for the first one-to-one release while the cause is investigated. In the controlled comparison, simple-peer and native RTCPeerConnection both transported audio and visibly non-black synthetic video on first call and reverse call, directly and through TURN. Replacing the library alone is not a demonstrated fix for camera capture, disabled tracks, or playback timing. A native adapter is worth revisiting if it passes the same cold-start scenario that the current wrapper fails. A media server is a separate decision for multiparty requirements; no paid infrastructure or production change follows from this review.

## Verification and hosted release gate

25 automated tests passed, including missing video after transport connects, a frame delayed 22 seconds, and a stale prior-call callback after hang-up. A browser run measured visible synthetic frames and received audio on first and reverse calls, with separate clean desktop (1280px) and phone-emulated (412px) contexts. The local preview remained within the remote stage; controls stayed below it, with no horizontal overflow.

Before launch, run a fresh physical cross-network call in both directions, followed by hang-up and redial without refresh. Require visible moving camera pictures and audible sound on both sides. If the issue repeats, record only call phase, track ready/muted events, transport type, frame counters and playback outcomes. Do not collect video, SDP, credentials, or IP addresses. Use those measurements to distinguish capture, transport, decoding, and playback before selecting further architectural changes.
