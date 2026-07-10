# Place Lens

Place Lens is a mobile-first web app for pointing a phone at a restaurant, building, museum, landmark, or other place and seeing likely nearby matches over the live camera view.

The MVP does not do computer vision yet. It combines:

- rear camera via `getUserMedia()`
- GPS location via `navigator.geolocation`
- compass/device orientation via `DeviceOrientationEvent`
- nearby place data from Google Places or mock data
- bearing, distance, and confidence scoring in the frontend

## Workspace

```text
backend/   FastAPI API, Google Places proxy, mock provider, SensorLog relay
frontend/  Next.js mobile web app, camera UI, sensors, ranking math
docs/      Architecture and workflow notes
scripts/   Local setup, dev, LAN, and ngrok helpers
data/      SensorLog sample CSVs used by backend tests and self-test
```

## Setup

```powershell
npm run setup
```

This installs frontend dependencies, creates `backend/.venv`, and installs backend Python dependencies.

## Environment

Create `backend/.env` for server-side secrets and local backend settings:

```env
GOOGLE_PLACES_API_KEY=your_server_side_key
SENSORLOG_UDP_HOST=0.0.0.0
SENSORLOG_UDP_PORT=52426
```

Optional frontend override:

```env
NEXT_PUBLIC_API_BASE_URL=http://localhost:8000
```

Do not put private Google API keys in frontend env vars. The browser calls FastAPI, and FastAPI sends the key to Google.

## Run Locally

```powershell
npm run dev
```

- Frontend: `http://localhost:3000`
- Backend: `http://localhost:8000`
- Health check: `http://localhost:8000/health`
- Places endpoint: `http://localhost:8000/api/places/nearby?lat=43.6426&lon=-79.3871`

Mock mode is automatic when `GOOGLE_PLACES_API_KEY` is missing or Google Places fails.

## Phone QA

Mobile browsers require HTTPS for camera, location, and orientation APIs outside localhost. For real phone testing, use:

```powershell
npm run dev:ngrok
```

Add an ngrok token to `.env` or `backend/.env` first:

```env
NGROK_AUTH_TOKEN=your_ngrok_token
```

`npm run dev:ngrok` starts FastAPI on `8000`, Next.js on `3000`, and a local proxy on `3002`. ngrok exposes only the proxy, which sends `/api` and `/api/sensorlog/ws` to FastAPI and everything else to Next.js. Open the printed Place Lens HTTPS URL on the phone.

On iOS, compass access must be requested from a user-tapped action. The Start button handles this with `DeviceOrientationEvent.requestPermission()` when Safari requires it.

## SensorLog Mode

SensorLog is developer QA instrumentation for raw iPhone sensor debugging. The backend listens for SensorLog CSV-over-UDP packets and relays normalized samples to the phone browser over WebSocket.

1. Run the app with `npm run dev` or `npm run dev:ngrok`.
2. Find the computer's LAN address with `npm run lan` or use the printed `dev:ngrok` SensorLog target.
3. In SensorLog on the iPhone, send UDP data to that LAN address on port `52426` unless `SENSORLOG_UDP_PORT` is changed.
4. Open Place Lens on the phone, enable `SensorLog mode`, and start scanning.

When SensorLog mode is active, the frontend uses SensorLog latitude/longitude, heading, attitude, acceleration, gyro, and related diagnostics instead of browser GPS/orientation/motion events. The camera still comes from the phone browser.

If packets are not appearing, open `/sensorlog-debug` on the same phone URL.

## Google Places

The backend uses Google Places Nearby Search around the user latitude/longitude and requests only the fields needed by the UI: place id, name, location, types, address, rating, open-now status, editorial summary, Google Maps URL, and photo metadata.

The app fetches nearby candidates first. Details are intentionally limited for the MVP to control cost; the UI ranks candidates locally instead of asking Google to identify what the camera sees.

## Matching

Google Places returns nearby places, not the exact object in the camera. Place Lens computes the match by calculating distance and bearing from the user to each place, comparing bearing with phone heading, scoring candidates by angular difference, distance, and a small rating boost, then projecting the best match over the camera feed.

The main utilities live in `frontend/lib/geo.ts`, with provider abstractions in `frontend/lib/places.ts` and `backend/app/services/places.py`.

## Checks

```powershell
npm run check
```

Runs frontend lint, frontend production build, backend compile checks, and backend tests. On Windows PowerShell, use `npm.cmd run check` if script execution policy blocks the `npm` shim.

## Known Limitations

- Browser compass data can be noisy, especially indoors or near metal.
- GPS accuracy varies by phone, browser, sky visibility, and network conditions.
- The camera feed is not doing visual recognition yet.
- The MVP identifies places using location, heading, and nearby place data.
- HTTPS is required for real mobile testing.
- Google Places usage may incur API costs.

## Next Phase Candidates

- real visual recognition
- ARCore, ARKit, or WebXR support
- better sensor fusion and calibration
- durable API contracts and provider validation
- stronger frontend tests for ranking, sensors, and overlay states
- hosted deployment layout for frontend plus backend
- persistent place history, route mode, and richer POI providers
