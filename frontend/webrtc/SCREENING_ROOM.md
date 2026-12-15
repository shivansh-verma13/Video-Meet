# Screening Room UI review

The six-screen React sample lives under `/screening`. The approved HTML and desktop/mobile PNGs guided this implementation. Use `npm start` for development and open `/screening`. The sample is separate from the existing live lobby at `/`; its routes do not load the legacy media or socket module.

- All media labels and Notes saves in the sample are fictional. The supplied still only renders in sample views; no live participant renders from it. The Meeting brief and its timestamped source use nested native disclosures and start closed. Requesting transcript consent never turns on recording in the sample.
- Recap edits and task selection invalidate approval. A confirmed save holds a single in-memory snapshot, with a working local note link. Reloading resets fictional data. No Notes auth, network transport, or storage is wired here.
- The UI draft contains `proposalId`, `title`, `body`, and meeting/segment `sources` for alignment with the meeting and Notes bridge experiments. In a real integration, an authenticated service must check immutable approval and idempotency; the UI state in this preview is not authorization.
- This branch does not modify call behavior, the Windows launcher, its smoke gate, hosting, or any production service.

## Verification and offline preview

```sh
npm ci
CI=true npm test -- --watchAll=false --runInBand
CI=true GENERATE_SOURCEMAP=false npm run build
python3 scripts/export-screening-preview.py build VideoMeet-Screening-Room.html
```

Open the exported HTML in a regular browser. Use Desktop or Mobile (390px) and the six tabs. The single file packages the tested React build and view switching without external requests. The local cloud browser returned 403 for the workspace preview server, so screenshots, pixel-level parity, and real screen-reader verification are not claimed. Browser-rendering and consent/live transport are distinct gates.

## Resumed reference review
Compared the prior 1440px and 390px Chromium captures against both approved sheets and the source HTML. Corrected the landing headline measure and status dot, participant-count placement, mobile call-title sizing, and duplicate Notes navigation. Kept one Back to recap action and a non-interactive approval hint. Regression coverage now includes independent nested disclosures, collapse on re-entry, and no overwrite after a simulated Notes save. The headline can wrap on narrow screens rather than overflow. Neither the reference image nor the sample preview is part of any live call.

## Independent sign-in and optional export pilot

The Screening Room has its own VideoMeet account screen, using a fictional local client by default and preserving guest use. The optional export pilot is dependency-injected: pass authenticated `authClient` and `exportClient` with a canonical `notesOrigin` and a server-authenticated `createRequest({proposalId,signal})` operation. The exported/demo App does not inject those clients. An authenticated draft must already have an immutable server-side approval; the local sample's selection is not server authorization. The notes popup is the only place to approve the write and see the saved note link. The rest of VideoMeet does not depend on it.

## Product entry and live signaling review

The default URL now opens Screening Room instead of the incompatible legacy lobby.
A deployment serves the frontend and an explicit same-origin `GET /videomeet/config`
returning JSON `{"mode":"product"}` to enable real sign-in and calling. Missing,
invalid, unavailable, or offline configuration falls back to the fictional sample,
which never initializes live calling. In product mode, `/auth/*` and `/socket.io`
are served on the same origin; the authenticated session is required for live call setup,
and camera and microphone remain off until the user selects Start.

The current build does not connect a sample recap to a real Notes account. The opt-in
cross-app export remains a separately injected pilot until a real meeting record and
its server-side approval are available. Neither the Windows gate nor hosted
Wi-Fi-to-cellular verification is replaced by this change.
