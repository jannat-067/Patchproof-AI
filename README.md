# PatchProof AI

PatchProof AI is an early-stage prototype for analyzing Python errors, proposing code patches, and presenting verification evidence for human review.

> **Prototype notice:** Without provider credentials, analysis and sandbox endpoints return clearly labeled mock results. Mock analysis does not generate a real patch, and the mock sandbox does not run tests. Live Gemini and BoxLite Cloud integrations have not yet been validated end to end.

## How it works

1. Upload a Python project as a ZIP archive.
2. Provide a traceback or describe the error.
3. Request structured analysis and a proposed unified diff.
4. Review the proposed patch and verification evidence.
5. Approve or reject the patch.

Patches are applied to a temporary extracted-project copy after approval. The original ZIP is kept separately; this prototype does not modify your local project or provide a download/export endpoint.

## Features

- ZIP validation and Python project file inventory
- Structured root-cause analysis through Gemini when configured
- Unified-diff validation and patching of an extracted project copy
- BoxLite sandbox runner interface
- Baseline and patched test-result reporting
- Human approval and rejection endpoints
- SQLite-backed analysis history and verification decisions

## Technology

- **Frontend:** React, Vite, Tailwind CSS, Lucide React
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

The BoxLite adapter is experimental and requires a BoxLite Cloud key. The BoxLite Python package is not installed from this project's requirements on native Windows; use a supported environment such as WSL when testing it.

## API overview

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/` | Basic service information |
| `GET` | `/health` | Health check |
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
- The BoxLite adapter requests outbound networking disabled, but its live behavior has not been validated end to end.
- Test dependencies from uploaded projects are not automatically installed in the sandbox.
- Project files are stored in temporary directories. Analysis history and verification decisions are stored in local SQLite; the browser keeps the recent project index in local storage. User accounts, project expiration/cleanup, and production persistence are not implemented.
- This prototype has no authentication. Do not expose it publicly or upload confidential projects.

These safeguards are prototype defenses, not a production security guarantee. Further security review and live integration testing are needed before handling untrusted projects at scale.

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE).
