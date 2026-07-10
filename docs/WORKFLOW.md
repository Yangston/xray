# Workflow

## First-Time Setup

```powershell
npm run setup
```

This installs frontend packages, creates `backend/.venv`, and installs Python dependencies.

## Local Development

```powershell
npm run dev
```

This starts the backend on `http://localhost:8000` and the frontend on `http://localhost:3000`. The script chooses the next backend port up to `8010` if `8000` is busy and passes that URL to the frontend.

You can also run services separately:

```powershell
npm run backend:dev
npm run frontend:dev
```

## Environment

Create `backend/.env` when local secrets or overrides are needed:

```env
GOOGLE_PLACES_API_KEY=your_server_side_key
SENSORLOG_UDP_HOST=0.0.0.0
SENSORLOG_UDP_PORT=52426
```

Use `frontend/.env.local` only for browser-safe frontend overrides:

```env
NEXT_PUBLIC_API_BASE_URL=http://localhost:8000
```

Keep private Google API keys out of frontend env vars.

## Phone QA

Mobile camera, location, and orientation APIs need HTTPS outside localhost. For real phone testing, prefer:

```powershell
npm run dev:ngrok
```

This starts the local backend, frontend, reverse proxy, and ngrok tunnel. Open the printed Place Lens HTTPS URL on the phone. The single HTTPS origin proxies browser app traffic and backend API/WebSocket traffic together, which avoids CORS and cross-host WebSocket issues.

SensorLog still sends UDP to the computer's LAN IP, not through ngrok. Use the printed LAN target or run:

```powershell
npm run lan
```

Then open the printed `/sensorlog-debug` URL if SensorLog packets are not appearing in the scanner.

## Checks

```powershell
npm run check
```

This runs frontend linting, frontend production build, backend compile checks, and backend API tests. On Windows PowerShell, `npm.cmd run check` is a useful fallback if script execution policy blocks the `npm` shim.

## Local Artifacts

Generated runtime files are ignored by git: logs, `.next`, `node_modules`, Python virtualenvs, pytest caches, and bytecode. If a dev run leaves logs in the repo root, they can be deleted safely after the session.
