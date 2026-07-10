# Architecture

Place Lens is a mobile-first web app backed by a small FastAPI service. The MVP identifies likely nearby places by combining camera, location, heading, and Google Places or mock place data. It does not perform visual recognition yet.

## Frontend

- Location: `frontend/`
- Framework: Next.js, React, TypeScript, Tailwind CSS
- Main route: `/`
- Developer route: `/sensorlog-debug`

The frontend owns camera permissions, browser geolocation/orientation/motion, SensorLog client selection, ranking math, the live camera overlay, candidate selection, and diagnostics UI.

Place matching happens locally in `frontend/lib/geo.ts`: distance and bearing are calculated from the user's location to each place, then scored against the current heading and optional rating data.

## Backend

- Location: `backend/`
- Framework: FastAPI
- Runtime: Python virtual environment at `backend/.venv`
- Main APIs: `/health`, `/api/places/nearby`, `/api/sensorlog/*`

The backend keeps private provider credentials server-side, proxies Google Places Nearby Search, falls back to mock places when no API key is configured or Google fails, and relays SensorLog UDP packets to browser clients over WebSocket.

## Data Flow

1. The user starts scanning in the browser.
2. The frontend requests camera, location, and orientation access, or uses SensorLog samples when that dev mode is enabled.
3. The frontend calls `GET /api/places/nearby?lat=...&lon=...&radius=...`.
4. The backend returns Google Places results or mock places.
5. The frontend ranks candidates using distance, bearing, heading difference, and rating boost.
6. The best match is projected over the live camera view and the candidate sheet remains available for low-confidence cases.

## SensorLog Relay

SensorLog is developer QA instrumentation for raw iPhone sensor debugging. The backend listens for CSV-over-UDP packets on `SENSORLOG_UDP_PORT` and publishes parsed samples through `/api/sensorlog/ws`. The frontend can switch from browser GPS/orientation/motion to SensorLog-derived values, while camera still comes from the browser.

## ngrok Proxy

`npm run dev:ngrok` starts FastAPI, Next.js, a local Node reverse proxy, and ngrok. The phone opens one HTTPS origin. The proxy sends `/api` and `/api/sensorlog/ws` to FastAPI and all other requests to Next.js, avoiding cross-origin camera, CORS, and WebSocket problems during mobile QA.

## Next Phase Candidates

- Visual recognition or AR platform integration.
- More explicit API contracts and provider response validation.
- Frontend test coverage for ranking, sensor selection, and overlay states.
- Deployment layout for hosted frontend plus durable backend.
