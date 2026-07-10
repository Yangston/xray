from pathlib import Path

from fastapi.testclient import TestClient

from app.main import app
from app.services.sensorlog import LineReassembler, SAMPLE_WIDTH, sample_from_fields, sample_from_line


client = TestClient(app)


def test_health() -> None:
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_nearby_places_mock_mode() -> None:
    response = client.get("/api/places/nearby?lat=43.6426&lon=-79.3871")
    payload = response.json()

    assert response.status_code == 200
    assert payload["source"] in {"mock", "google"}
    assert len(payload["places"]) > 0
    assert {"id", "name", "location"}.issubset(payload["places"][0])


def test_sensorlog_status_and_debug_shape() -> None:
    status_response = client.get("/api/sensorlog/status")
    status_payload = status_response.json()

    assert status_response.status_code == 200
    assert isinstance(status_payload["enabled"], bool)
    assert status_payload["udpPort"] == 52426
    assert {"sampleCount", "packetCount", "subscriberCount"}.issubset(status_payload)

    debug_response = client.get("/api/sensorlog/debug")
    debug_payload = debug_response.json()

    assert debug_response.status_code == 200
    assert {"status", "latest", "expected"}.issubset(debug_payload)
    assert debug_payload["expected"]["webSocketPath"] == "/api/sensorlog/ws"


def test_sensorlog_sample_mapping() -> None:
    sample_path = Path(__file__).parents[2] / "data" / "sensorlog_formatted_20260120_001340.csv"
    line = sample_path.read_text(encoding="utf-8").splitlines()[1]
    row = line.split(",")

    assert len(row) == SAMPLE_WIDTH
    sample = sample_from_fields(row, src_ip="192.168.0.206", src_port=58327)
    line_sample = sample_from_line(line, src_ip="192.168.0.206", src_port=58327)

    assert sample is not None
    assert line_sample is not None
    assert sample["location"]["lat"] == 43.64005644728922
    assert sample["location"]["lon"] == -79.39207075236561
    assert round(sample["orientation"]["heading"]) == 236
    assert sample["motion"]["rotationRate"]["alpha"] is not None


def test_sensorlog_line_reassembler_matches_reference_behavior() -> None:
    line = Path(__file__).parents[2] / "data" / "sensorlog_formatted_20260120_001340.csv"
    sample_line = line.read_text(encoding="utf-8").splitlines()[1]
    reassembler = LineReassembler()

    assert reassembler.feed(sample_line[:250]) == []
    assert reassembler.buffered_bytes > 0
    assert reassembler.feed(sample_line[250:] + "\n") == [sample_line]
    assert reassembler.buffered_bytes == 0
