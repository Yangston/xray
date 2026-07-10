from contextlib import asynccontextmanager
from pathlib import Path
import socket

from fastapi import FastAPI, HTTPException, Query, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.services.places import get_places_provider
from app.services.sensorlog import SensorLogHub, sample_from_line

settings = get_settings()
sensorlog_hub = SensorLogHub()


@asynccontextmanager
async def lifespan(_: FastAPI):
    await sensorlog_hub.start(settings.sensorlog_udp_host, settings.sensorlog_udp_port)
    try:
        yield
    finally:
        sensorlog_hub.stop()


app = FastAPI(
    title=settings.app_name,
    version="0.1.0",
    description="Backend API for mobile place-lens discovery.",
    lifespan=lifespan
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_origin_regex=settings.cors_origin_regex,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"]
)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get(f"{settings.api_prefix}/sensorlog/status")
def sensorlog_status() -> dict:
    return sensorlog_hub.status(settings.sensorlog_udp_host, settings.sensorlog_udp_port)


@app.get(f"{settings.api_prefix}/sensorlog/latest")
def sensorlog_latest() -> dict:
    return {
        "status": sensorlog_hub.status(settings.sensorlog_udp_host, settings.sensorlog_udp_port),
        "sample": sensorlog_hub.latest,
    }


@app.get(f"{settings.api_prefix}/sensorlog/debug")
def sensorlog_debug(request: Request) -> dict:
    return {
        "status": sensorlog_hub.status(settings.sensorlog_udp_host, settings.sensorlog_udp_port),
        "latest": sensorlog_hub.latest,
        "expected": {
            "sensorLogTarget": f"<computer LAN IP>:{settings.sensorlog_udp_port}",
            "backendHttp": str(request.base_url).rstrip("/"),
            "webSocketPath": f"{settings.api_prefix}/sensorlog/ws",
        },
    }


@app.post(f"{settings.api_prefix}/sensorlog/self-test")
def sensorlog_self_test() -> dict:
    sample_path = Path(__file__).resolve().parents[2] / "data" / "sensorlog_formatted_20260120_001340.csv"
    if not sample_path.exists():
        raise HTTPException(status_code=404, detail="Sample SensorLog CSV not found.")

    line = sample_path.read_text(encoding="utf-8").splitlines()[1]
    parsed = sample_from_line(line, src_ip="127.0.0.1", src_port=settings.sensorlog_udp_port)
    if parsed is None:
        raise HTTPException(status_code=422, detail="Bundled SensorLog sample could not be parsed.")

    payload = (line + "\n").encode("utf-8")
    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        sock.sendto(payload[:320], ("127.0.0.1", settings.sensorlog_udp_port))
        sock.sendto(payload[320:], ("127.0.0.1", settings.sensorlog_udp_port))
    finally:
        sock.close()

    return {
        "sent": True,
        "bytes": len(payload),
        "target": f"127.0.0.1:{settings.sensorlog_udp_port}",
        "expectedSample": parsed["sample"],
        "expectedHeading": parsed["orientation"]["heading"],
        "status": sensorlog_hub.status(settings.sensorlog_udp_host, settings.sensorlog_udp_port),
    }


@app.websocket(f"{settings.api_prefix}/sensorlog/ws")
async def sensorlog_ws(websocket: WebSocket) -> None:
    await websocket.accept()
    queue = sensorlog_hub.subscribe()
    try:
        while True:
            sample = await queue.get()
            await websocket.send_json(sample)
    except WebSocketDisconnect:
        pass
    finally:
        sensorlog_hub.unsubscribe(queue)


@app.get(f"{settings.api_prefix}/places/nearby")
def nearby_places(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
    radius: int = Query(750, ge=50, le=3000)
) -> dict:
    provider = get_places_provider(settings)
    return provider.nearby(lat=lat, lon=lon, radius_meters=radius)
