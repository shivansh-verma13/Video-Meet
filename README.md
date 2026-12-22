# VideoMeet

A workspace for one-to-one video calls with a record you can check: join a call, see captions when both people agree, and approve a recap before you keep it.

**Live site: [videomeeet.netlify.app](https://videomeeet.netlify.app/screening)** · Try the sample without an account, or sign in to make a call ([sample-only copy on GitHub Pages](https://shivansh-verma13.github.io/Video-Meet/))

Backend: [VideoMeetBackend](https://github.com/shivansh-verma13/VideoMeetBackend)

## What works where

| | Live site | On your computer | GitHub Pages |
|---|---|---|---|
| Sample meeting (simulated, no account) | Yes | Yes | Yes |
| Accounts | Yes | Yes | No |
| Real one-to-one calls | Yes, as a pilot, by call ID | Yes | No |
| Captions when both agree, saved history | Yes, as a pilot | Yes | No |
| Call links | No | Yes | No |
| Recap drafts and follow-ups | No | Yes | No |

The sample meeting is fictional: its camera and mic controls, recap and saving to Notes are simulated. Live calling on the public site is a pilot, so it may be limited or switched off by the server.

## Features

- Home screen with start call, join, and your saved meetings
- Pre-join lobby with camera preview, device pickers and the captions choice
- One-to-one calls, with expiring call links in the local version
- Captions only when both people agree, and either can turn them off
- Recap drafts that only you see until you approve them (local version)
- Light, dark and auto themes

## Run it

Needs Node.js 22.13 or later (the Netlify build uses 24).

The sample app on its own:

```sh
cd frontend/webrtc
npm ci
npm run build:vite
npm run preview:vite
```

The full app, including call links and recaps, on one computer. Clone the backend next to this repository, then:

```sh
cd frontend/webrtc
npm ci
npm run build:vite

cd ../../../VideoMeetBackend/public-auth
npm ci
VIDEOMEET_UI_DIR=../../Video-Meet/frontend/webrtc/vite-build node release/start-local.js
```

In PowerShell, replace the last line with:

```powershell
$env:VIDEOMEET_UI_DIR = "..\..\Video-Meet\frontend\webrtc\vite-build"; node release/start-local.js
```

Then open http://127.0.0.1:5055/screening. To try a call, use two browsers (or one normal and one private window) with two accounts.

## Test

```sh
cd frontend/webrtc
npm test -- --watchAll=false
```

## Layout

| Path | Contents |
|---|---|
| `frontend/webrtc/src/design` | Colour, type and theme tokens |
| `frontend/webrtc/src/shell` | App shell, Home, meetings and recap screens |
| `frontend/webrtc/src/live` | Lobby, call screen, captions and call links |
| `frontend/webrtc/src/screening` | Routes, sign-in and the sample screens |
| `server/` | Small legacy signalling server |
| `netlify.toml` | Live site build and account proxy rules |

## Deployment

- Netlify builds the live site from `master` using `netlify.toml`, and makes a preview for each pull request.
- GitHub Actions runs the tests and build, and publishes the GitHub Pages mirror from `master`.
- Never put invite links, credentials or private addresses in build settings.

## Contributing

`master` is protected: open a pull request and wait for the `build` and `startup` checks.