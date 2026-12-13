# PatchProof AI

PatchProof AI is an early-stage prototype with an account-based code editor for editing and explaining source code in many languages, alongside a Python project analyzer for proposing patches and presenting verification evidence for human review.

> **Prototype notice:** Without provider credentials, analysis and sandbox endpoints return clearly labeled mock results. Mock analysis does not generate a real patch, and the mock sandbox does not run tests. Code explanations require Gemini credentials; Python editor execution requires a BoxLite Cloud key and fails explicitly when the runner is unavailable. Live Gemini and BoxLite Cloud integrations have not yet been validated end to end.

## How it works

1. Register or sign in to your account.
2. Use the code editor to write or open source files, run supported code, and request beginner-friendly, line-by-line explanations.
3. Or upload a Python project as a ZIP archive, provide a traceback, and request a proposed unified diff.
4. Review the patch verification evidence and approve or reject the patch.

Editing and explanations support many editor language modes, with plain-text/custom-language fallback. Running code is currently limited to Python, JavaScript, HTML, and CSS: Python runs in BoxLite Cloud, JavaScript runs in a restricted browser worker, and HTML/CSS render in a script-disabled preview. Other languages remain editable and explainable but cannot be run yet. Patch analysis and verification remain Python-project workflows. Patches are applied to a temporary extracted-project copy after approval. The original ZIP is kept separately; this prototype does not modify your local project or provide a download/export endpoint.

## Features

- ZIP validation and Python project file inventory
- Structured root-cause analysis through Gemini when configured
- Unified-diff validation and patching of an extracted project copy
- BoxLite sandbox runner interface
- Baseline and patched test-result reporting
- Human approval and rejection endpoints
- SQLite-backed analysis history and verification decisions
- Account registration, login, expiring sessions, and per-account project ownership
- Browser-based multi-language code editor with local drafts and line-by-line explanations
- Restricted Python execution and sandboxed JavaScript/HTML/CSS previews

## Technology

- **Frontend:** React, Vite, CodeMirror, Tailwind CSS, Lucide React
- **Backend:** Python, FastAPI, Pydantic
- **AI:** Gemini via the `google-genai` SDK
- **Sandbox:** BoxLite Cloud adapter
- **Persistence:** SQLite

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
- Python editor runs use an ephemeral BoxLite container with outbound networking disabled, 1 CPU, 512 MiB memory, a 10-second limit, and capped output. JavaScript runs in a sandboxed browser worker with network access blocked and a 5-second limit. HTML/CSS previews run in a sandboxed frame with scripts and external connections disabled.
- The BoxLite adapter requests outbound networking disabled, but its live behavior has not been validated end to end.
- Test dependencies from uploaded projects are not automatically installed in the sandbox.
- Project files are stored in temporary directories. Accounts, sessions, analysis history, and verification decisions are stored in local SQLite; editor drafts and the recent project index are stored in browser local storage. Project expiration/cleanup and production persistence are not implemented.
- Submitted code is sent to Gemini for explanation when configured; editor code is not executed. Do not submit confidential code unless you have reviewed the provider’s data-handling terms.

These safeguards are prototype defenses, not a production security guarantee. Further security review and live integration testing are needed before handling untrusted projects at scale.

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE).
