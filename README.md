# VideoMeet

**[Try the VideoMeet recruiter demo](https://shivansh-verma13.github.io/Video-Meet/)** · No account required

VideoMeet is a meeting workspace prototype for preparing, joining, and following up on client calls. The portfolio build opens a fictional Northline meeting and its six Screening Room screens: landing, workspace, pre-meeting, in-meeting, recap, and Notes connection.

In this public demo, camera and mic controls, the recap, and saving to Notes are simulated. It makes no real calls, AI requests, or account writes. The separate **Live call access** and **Sign in** pages describe availability; they do not open a private test service.

## Run locally

```sh
cd frontend/webrtc
npm ci
npm run build:vite
npm run preview:vite
```

## Rebuild the public GitHub Pages artifact

```sh
cd frontend/webrtc
VITE_PUBLIC_PORTFOLIO=true npm run build:vite -- --base=./ --outDir=portfolio-dist
touch portfolio-dist/.nojekyll
```

GitHub Actions runs this build from `master` and deploys the generated artifact to GitHub Pages. Pull requests run the build and tests without deploying. The build uses hash routes so deep links work on GitHub Pages without server rewrites. Leave the standalone public URL settings unset unless a separate, verified HTTPS service is available for public access. Never configure them with a private staging address, an invite link, or credentials.
