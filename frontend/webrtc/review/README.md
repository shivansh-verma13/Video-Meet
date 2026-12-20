# Local reviewed meeting rehearsal

This harness uses fictional sessions and media to exercise the real call screen,
signed API routes, transcript review, cited answers, and Mongo-backed saved
recaps. It is not a deployment, uses no public accounts, and does not validate
a public speech engine or the Notes application.

In a loopback-only sandbox, start a disposable MongoDB and a local TURN server.
The TURN fixture expects port 44790 on 127.0.0.1 with credentials
`fixture-call` / `fictional-only`, and loopback peers enabled. Never apply those
settings to a public TURN host. Build and run:

```bash
node_modules/.bin/vite build --config vite.fixture.config.mjs
VIDEOMEET_REVIEW_BACKEND=/path/to/backend/public-auth \
VIDEOMEET_REVIEW_MONGO=mongodb://127.0.0.1:45591 \
PLAYWRIGHT_ENTRY=/path/to/playwright-core/index.mjs \
CHROME_BIN=/path/to/chromium node review/public-call-browser.mjs
```

Expected: a peer can quote a reviewed correction but not the raw draft. When
both approve the same revision, the recap reopens after reload. An unrelated
account sees no recap. Either participant can remove it, and subsequent
questions cannot retrieve the removed evidence.
