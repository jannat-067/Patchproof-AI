# PatchProof AI frontend

The React/Vite frontend provides a public home page, account registration and
login, and an authenticated verification dashboard.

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

## Account workflow

- `/` is the public home page.
- `/register` creates an account with full name, username, email, password, and
  password confirmation.
- `/login` accepts a username or email and password.
- Successful login opens `/dashboard`; signing out returns to the home page.

The backend stores password hashes and issues expiring sessions. Uploaded
projects are associated with the signed-in account.

## Checks

```powershell
npm run lint
npm run build
```
