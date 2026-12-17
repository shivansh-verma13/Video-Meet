# Signed-in local Ask transcript review

This extends the existing fictional Meeting AI workspace, not the public app.
Ask is visible only inside the same-origin, server-enabled loopback pilot.
The browser sends only the question under the signed-in account cookie. During
the meeting it displays verbatim read-only excerpts and collapsible exact
meeting, segment and revision sources. Unresolved or malformed evidence is not
rendered. Empty, unsupported and action requests get distinct status messages.

Run `node --test scripts/meeting-ai-api.test.mjs` and `npm run build:vite`.
Run `scripts/meeting-ai-paired-browser.mjs` against VideoMeetBackend
`2dfb7b1b19a6c86c18cbea90a1a577feab97ca70` (or compatible later revision)
using `VIDEOMEET_AI_BACKEND` pointing to its `public-auth` directory. The local
Chromium harness exercises the actual backend and signs in as three fictional
accounts. No live transcript, browser session, external service, or saved note
is involved.
