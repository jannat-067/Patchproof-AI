# PatchProof AI frontend

The React/Vite frontend provides a public home page, account registration and
login, an authenticated code editor, and a Python patch-verification dashboard.

## Run locally

From this directory, install dependencies and start Vite:

```powershell
npm install
npm run dev
```

Start the backend separately from the repository root as described in
[the project README](../README.md). The frontend uses
`http://127.0.0.1:8000` by default; set `VITE_API_BASE_URL` in a frontend `.env`
file to use another backend URL.

For production, set `VITE_API_BASE_URL` in the hosting provider's frontend
environment settings. The app checks `/health` before API requests and retries
at bounded intervals if the backend does not respond. A wake-up countdown is
shown only after a health check fails; successful checks do not show a timer.
The app does not send continuous keepalive traffic while idle.

## Account workflow

- `/` is the public home page.
- `/register` creates an account with full name, username, email, password, and
  password confirmation.
- `/login` accepts a username or email and password.
- Successful login opens `/dashboard`; signing out returns to the home page.
- `/editor` provides a CodeMirror editor with many language modes, local file
  open/download with extensions matched to the selected language, and
  browser-local drafts scoped to the signed-in account.
- Choose **Web Playground (HTML/CSS/JS)** from the language selector to edit
  connected `index.html`, `styles.css`, and `script.js` tabs and run their
  combined preview.
- The Explain action sends code to the authenticated `/code/explain` endpoint
  for line-by-line explanations and does not execute it.
- The Run button supports Python through the isolated BoxLite Cloud runner,
  JavaScript through a restricted browser worker, and HTML/CSS in a
  script-disabled preview. Python execution requires `BOXLITE_API_KEY`.
- The editor and explanations support many languages, while project patch
  analysis and verification remain Python-focused.

The backend stores password hashes and issues expiring sessions. Uploaded
projects are associated with the signed-in account.

## Checks

```powershell
npm run lint
npm run build
```
