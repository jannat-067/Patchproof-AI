<p align="center">
  <img src="image/Logo.jpeg" alt="TASync team logo" width="220">
</p>


<p align="center">
  AI-assisted Python bug analysis with reviewable patches and human approval.
  <br>
  Built by <strong>TASync</strong>
</p>

PatchProof AI is an early-stage prototype combining a multi-language code
editor with a Python project analysis and patch-review workflow. It aims to
help developers inspect proposed fixes and verification evidence before
approving changes.

> **Prototype notice:** Without provider credentials, analysis and sandbox endpoints return clearly labeled mock results. Mock analysis does not generate a real patch, and the mock sandbox does not run tests. Code explanations require Gemini credentials; Python editor execution requires a BoxLite Cloud key and fails explicitly when the runner is unavailable. Live Gemini and BoxLite Cloud integrations have not yet been validated end to end.

## Contents

- [Features](#features)
- [How it works](#how-it-works)
- [Technology](#technology)
- [Run locally](#run-locally)
- [Deployment](#deploy-the-frontend-on-vercel-and-the-api-on-render)
- [API overview](#api-overview)
- [Demo policies](#demo-policies)
- [Tests and checks](#tests-and-checks)
- [Security and limitations](#security-and-limitations)
- [License](#license)

## How it works

1. Register or sign in to your account.
2. Use the code editor to write or open source files, run supported code, and request beginner-friendly, line-by-line explanations.
3. Or upload a Python project as a ZIP archive, provide a traceback, and request a proposed unified diff.
4. Review the patch verification evidence and approve or reject the patch.

Editing and explanations support many editor language modes, with plain-text/custom-language fallback. Running code is currently limited to Python, JavaScript, HTML, and CSS. Python runs in BoxLite Cloud. The standard editor uses a restricted worker for JavaScript and a script-disabled preview for HTML/CSS; the Web Playground connects its HTML, CSS, and JavaScript tabs in a sandboxed browser preview with external network requests blocked. Other languages remain editable and explainable but cannot be run yet. Patch analysis and verification remain Python-project workflows. Patches are applied to a temporary extracted-project copy after approval. The original ZIP is kept separately; this prototype does not modify your local project or provide a download/export endpoint.

## Features

- ZIP validation and Python project file inventory
- Structured root-cause analysis through Gemini when configured
- Unified-diff validation and patching of an extracted project copy
- BoxLite sandbox runner interface
- Baseline and patched test-result reporting
- Human approval and rejection endpoints
- SQLite-backed local history and PostgreSQL-backed Render history and verification decisions
- Account registration, login, expiring sessions, and per-account project ownership
- Browser-based multi-language code editor with local drafts and line-by-line explanations
- Connected HTML/CSS/JavaScript Web Playground and restricted Python execution

## Technology

- **Frontend:** React, Vite, CodeMirror, Tailwind CSS, Lucide React
- **Backend:** Python, FastAPI, Pydantic
- **AI:** Gemini via the `google-genai` SDK
- **Sandbox:** BoxLite Cloud adapter
- **Persistence:** SQLite locally; PostgreSQL on Render

## Requirements

- Python 3.10 or newer
- Node.js and npm
- Git
- Optional for live integrations:
  - Gemini API key and a model name available to your account
  - BoxLite Cloud account and API key
  - Linux, macOS, or WSL for installing the BoxLite Python SDK

## Run locally

### Backend

From the repository root, create a virtual environment and install dependencies:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r backend\requirements.txt
Copy-Item backend\.env.example backend\.env
```

Start the API:

```powershell
python -m uvicorn backend.main:app --reload --host 127.0.0.1 --port 8000
```

Interactive API documentation: [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs)

### Frontend

In a second terminal:

```powershell
cd frontend
npm install
Copy-Item .env.example .env
npm run dev
```

Open the local URL printed by Vite, typically [http://localhost:5173](http://localhost:5173).

## Deploy the frontend on Vercel and the API on Render

The Render Blueprint in `render.yaml` deploys the FastAPI backend and a free
Render PostgreSQL database. Deploy the Vite frontend from `frontend` as a
separate Vercel project. The free backend sleeps after inactivity and has an
ephemeral filesystem. Accounts, sessions, analyses, and verification decisions
use PostgreSQL, but uploaded project files remain in temporary directories and
can disappear after a restart or spin-down. Render's free PostgreSQL database
expires after 30 days. Use this setup as a demo with sample data, not for
production use.

1. Push the repository to GitHub. Do not commit `.env` files or API keys.
2. Import the repository in Vercel. Set the **Root Directory** to `frontend`
   and deploy. The `frontend/vercel.json` rewrite supports direct navigation to
   frontend routes.
3. In Render, choose **New → Blueprint**, select the same repository, and
   deploy `render.yaml`. The Blueprint creates the API service and free
   PostgreSQL database, and sets `DATABASE_URL` for the API. When prompted for
   `CORS_ORIGINS`, enter the exact Vercel site origin, such as
   `https://your-project.vercel.app` (no trailing slash or path).
4. Copy the Render API's `onrender.com` URL. In Vercel project settings, add
   `VITE_API_BASE_URL` with that URL for the Production environment, then
   redeploy the frontend.
5. If you want live Gemini analysis, add `GEMINI_API_KEY` and `GEMINI_MODEL`
   under the `patchproof-api` service's environment settings. Without Gemini
   credentials, analysis returns a mock result and does not generate a patch.
   Keep provider keys in Render environment settings, never in the repository
   or frontend environment.
6. Open the Vercel site, register an account, and test with a non-sensitive
   sample project. Check `https://<patchproof-api-url>/health` if the frontend
   cannot connect; a sleeping free backend may take a minute to wake.

If you use a custom domain or need Vercel preview deployments to call the API,
add each exact frontend origin to Render's `CORS_ORIGINS` value as a
comma-separated list. Render's free backend is not a production hosting tier;
use persistent database and file storage before accepting real user data.

## Optional provider configuration

Edit `backend\.env` for server-side credentials:

```dotenv
GEMINI_API_KEY=your-gemini-api-key
GEMINI_MODEL=your-available-model-name
BOXLITE_API_KEY=your-boxlite-cloud-key
BOXLITE_REST_URL=https://api.boxlite.ai
```

Choose a `GEMINI_MODEL` that is available to your account. Provider keys belong only in the backend environment file—never put them in frontend variables or commit `.env` files.

The BoxLite adapter is experimental and requires a BoxLite Cloud key. The BoxLite Python package is not installed from this project's requirements on native Windows; use a supported environment such as WSL when testing Python execution.

### Enable real pytest verification in BoxLite

The test runner executes inside a separate BoxLite container, not in Render's
Python environment. The default BoxLite image does not include `pytest`. To
enable real test runs without installing Docker locally:

1. Push `backend/boxlite/Dockerfile` and
   `.github/workflows/publish-boxlite-image.yml` to the GitHub repository and
   branch used for deployment.
2. In GitHub, open **Actions → Publish BoxLite pytest image → Run workflow**.
   The GitHub-hosted runner builds the image and publishes it to GitHub
   Container Registry using the workflow's `GITHUB_TOKEN`; no local Docker
   installation or registry secret is needed.
3. In the repository's **Packages**, open `patchproof-pytest` and change its
   visibility to **Public** so BoxLite Cloud can pull it.
4. In the Render `patchproof-api` service, set `BOXLITE_IMAGE` to
   `ghcr.io/<github-owner>/patchproof-pytest:1`, then redeploy the backend.

This image is used for sandbox test runs and Python editor execution. It
installs `pytest` only; dependencies belonging to uploaded projects are not
automatically installed. Keep outbound networking disabled for sandbox
execution.

Adding `pytest` to Render's `requirements.txt` or to an uploaded project's
`requirements.txt` does not install it in the BoxLite container.

## API overview

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/` | Basic service information |
| `GET` | `/health` | Health check |
| `POST` | `/auth/register` | Register an account |
| `POST` | `/auth/login` | Sign in |
| `POST` | `/code/explain` | Explain source code line by line (authenticated; not executed) |
| `POST` | `/code/run` | Run Python source in BoxLite Cloud (authenticated) |
| `POST` | `/projects/upload` | Validate a ZIP and inspect project files |
| `POST` | `/projects/{project_id}/analyze` | Analyze a traceback and source context |
| `GET` | `/projects/{project_id}/analysis-history` | Retrieve recent analyses for a project |
| `POST` | `/projects/{project_id}/sandbox-test` | Request sandbox testing |
| `POST` | `/projects/{project_id}/verify-patch` | Validate a diff and compare baseline/patched results |
| `POST` | `/projects/{project_id}/approve-patch` | Record approval and apply the patch to the extracted copy |
| `POST` | `/projects/{project_id}/reject-patch` | Record rejection |

## Demo policies

The app footer links to the Privacy Notice (`/privacy`) and Terms of Use
(`/terms`). These plain-language disclosures describe the current hackathon
prototype; they are not jurisdiction-specific legal advice and should be
reviewed before broader or production use. Browser storage and cookie
disclosures are included in the Privacy Notice; there is no separate cookie
policy for this prototype.

## Tests and checks

Backend tests:

```powershell
.\.venv\Scripts\python.exe -m pytest -q backend\tests
```

Frontend build and lint:

```powershell
cd frontend
npm run build
npm run lint
```

Tests use mocks where appropriate. Passing mock-mode tests does not prove that Gemini or BoxLite Cloud made a real request or executed tests.

## Security and limitations

- ZIP uploads are limited by file size, entry count, and extracted size; path traversal and symbolic links are rejected.
- Project inspection reads source files but does not execute uploaded code.
- When configured, relevant source context is sent to Gemini. A project copy is sent to BoxLite Cloud for real sandbox verification.
- Python editor runs use an ephemeral BoxLite container with outbound networking disabled, 1 CPU, 512 MiB memory, a 10-second limit, and capped output. Standalone JavaScript runs in a restricted browser worker with network access blocked and a 5-second limit. The Web Playground runs its connected HTML/CSS/JavaScript in a sandboxed frame with external connections blocked; its JavaScript has a 5-second timeout. The standard HTML/CSS preview disables scripts.
- The BoxLite adapter requests outbound networking disabled, but its live behavior has not been validated end to end.
- Test dependencies from uploaded projects are not automatically installed in the sandbox.
- Project files are stored in temporary directories and are not persisted by the Render service. Local development uses SQLite; Render uses PostgreSQL through `DATABASE_URL`. Render's free PostgreSQL database expires after 30 days. Editor drafts and the recent project index are stored in browser local storage. Project expiration/cleanup and production file storage are not implemented.
- Code submitted for explanation is sent to Gemini when configured. Runnable editor code runs only in the isolated environments described above. Do not submit confidential code unless you have reviewed the provider’s data-handling terms.

These safeguards are prototype defenses, not a production security guarantee. Further security review and live integration testing are needed before handling untrusted projects at scale.
<p align="center">
  <img src="frontend/public/tasync.png" alt="TASync team logo" width="220">
</p>

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE).
