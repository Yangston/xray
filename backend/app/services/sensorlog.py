from __future__ import annotations

import asyncio
import csv
import math
import socket
import threading
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime
from io import StringIO
from typing import Any


SENSORLOG_COLUMNS = [
    "loggingTime",
    "loggingSample",
    "locationTimestamp_since1970",
    "locationLatitude",
    "locationLongitude",
    "locationAltitude",
    "locationSpeed",
    "locationSpeedAccuracy",
    "locationCourse",
    "locationCourseAccuracy",
    "locationHorizontalAccuracy",
    "locationVerticalAccuracy",
    "locationFloor",
    "locationHeadingX",
    "locationHeadingY",
    "locationHeadingZ",
    "locationHeadingAccuracy",
    "locationTrueHeading",
    "locationMagneticHeading",
    "locationHeadingTimestamp_since1970",
    "accelerometerTimestamp_since1970",
    "accelerometerAccelerationX",
    "accelerometerAccelerationY",
    "accelerometerAccelerationZ",
    "gyroscopeTimestamp_since1970",
    "gyroscopeRotationRateX",
    "gyroscopeRotationRateY",
    "gyroscopeRotationRateZ",
    "magnetometerTimestamp_since1970",
    "magnetometerX",
    "magnetometerY",
    "magnetometerZ",
    "deviceMotionTimestamp_since1970",
    "deviceMotionAttitudeRoll",
    "deviceMotionAttitudePitch",
    "deviceMotionAttitudeYaw",
    "deviceMotionRotationRateX",
    "deviceMotionRotationRateY",
    "deviceMotionRotationRateZ",
    "deviceMotionGravityX",
    "deviceMotionGravityY",
    "deviceMotionGravityZ",
    "deviceMotionUserAccelerationX",
    "deviceMotionUserAccelerationY",
    "deviceMotionUserAccelerationZ",
    "deviceMotionMagneticFieldX",
    "deviceMotionMagneticFieldY",
    "deviceMotionMagneticFieldZ",
    "deviceMotionMagneticFieldCalibrationAccuracy",
    "deviceMotionQuaternionX",
    "deviceMotionQuaternionY",
    "deviceMotionQuaternionZ",
    "deviceMotionQuaternionW",
    "altimeterTimestamp_since1970",
    "altimeterRelativeAltitude",
    "altimeterPressure",
    "pedometerTimestamp_since1970",
    "pedometerStartDate_since1970",
    "pedometerNumberOfSteps",
    "pedometerDistance",
    "pedometerCurrentPace",
    "pedometerCurrentCadence",
    "pedometerFloorsAscended",
    "pedometerFloorsDescended",
    "motionActivityTimestamp_since1970",
    "motionActivityStationary",
    "motionActivityWalking",
    "motionActivityRunning",
    "motionActivityAutomotive",
    "motionActivityCycling",
    "motionActivityUnknown",
    "motionActivityConfidence",
    "IP_Timestamp_since1970",
    "IP_en0",
    "IP_pdp_ip0",
    "deviceID",
    "deviceOrientationTimeStamp_since1970",
    "deviceOrientation",
    "batteryTimeStamp_since1970",
    "batteryState",
    "batteryLevel",
    "label",
]

SAMPLE_WIDTH = len(SENSORLOG_COLUMNS)


def _as_float(value: str | None) -> float | None:
    if value is None:
        return None
    try:
        number = float(value)
    except ValueError:
        return None
    if not math.isfinite(number) or number <= -9999:
        return None
    return number


def _as_int(value: str | None) -> int | None:
    number = _as_float(value)
    return int(number) if number is not None else None


def _timestamp_ms(value: str | None) -> int | None:
    number = _as_float(value)
    if number is None:
        return None
    return round(number * 1000)


def _normalize_heading(value: float | None) -> float | None:
    if value is None:
        return None
    return value % 360


def _radians_to_degrees(value: float | None) -> float | None:
    if value is None:
        return None
    return math.degrees(value)


def _degrees_per_second(value: float | None) -> float | None:
    return _radians_to_degrees(value)


class LineReassembler:
    """Reassemble newline-terminated SensorLog CSV rows from UDP packet text."""

    def __init__(self) -> None:
        self._buffer = ""

    def feed(self, text: str) -> list[str]:
        self._buffer += text
        if "\n" not in self._buffer:
            return []
        parts = self._buffer.split("\n")
        self._buffer = parts[-1]
        return [part.strip("\r") for part in parts[:-1] if part.strip()]

    @property
    def buffered_bytes(self) -> int:
        return len(self._buffer.encode("utf-8", errors="replace"))


def sample_from_fields(fields: list[str], src_ip: str, src_port: int) -> dict[str, Any] | None:
    if not fields or len(fields) > SAMPLE_WIDTH or fields[0] == "loggingTime":
        return None
    if len(fields) < SAMPLE_WIDTH:
        fields = fields + [""] * (SAMPLE_WIDTH - len(fields))

    row = dict(zip(SENSORLOG_COLUMNS, fields, strict=True))
    lat = _as_float(row["locationLatitude"])
    lon = _as_float(row["locationLongitude"])
    if lat is None or lon is None:
        return None

    true_heading = _normalize_heading(_as_float(row["locationTrueHeading"]))
    magnetic_heading = _normalize_heading(_as_float(row["locationMagneticHeading"]))
    course = _normalize_heading(_as_float(row["locationCourse"]))
    yaw_heading = _normalize_heading(_radians_to_degrees(_as_float(row["deviceMotionAttitudeYaw"])))
    heading = true_heading if true_heading is not None else magnetic_heading if magnetic_heading is not None else course if course is not None else yaw_heading
    now_ms = round(datetime.now(UTC).timestamp() * 1000)

    return {
        "source": {"ip": src_ip, "port": src_port},
        "receivedAt": now_ms,
        "sample": _as_int(row["loggingSample"]),
        "deviceId": row["deviceID"] or None,
        "location": {
            "lat": lat,
            "lon": lon,
            "altitude": _as_float(row["locationAltitude"]),
            "accuracy": _as_float(row["locationHorizontalAccuracy"]),
            "altitudeAccuracy": _as_float(row["locationVerticalAccuracy"]),
            "speed": _as_float(row["locationSpeed"]),
            "course": course,
            "timestamp": _timestamp_ms(row["locationTimestamp_since1970"]),
        },
        "orientation": {
            "heading": heading,
            "trueHeading": true_heading,
            "magneticHeading": magnetic_heading,
            "headingAccuracy": _as_float(row["locationHeadingAccuracy"]),
            "roll": _radians_to_degrees(_as_float(row["deviceMotionAttitudeRoll"])),
            "pitch": _radians_to_degrees(_as_float(row["deviceMotionAttitudePitch"])),
            "yaw": yaw_heading,
            "quaternion": {
                "x": _as_float(row["deviceMotionQuaternionX"]),
                "y": _as_float(row["deviceMotionQuaternionY"]),
                "z": _as_float(row["deviceMotionQuaternionZ"]),
                "w": _as_float(row["deviceMotionQuaternionW"]),
            },
            "timestamp": _timestamp_ms(row["locationHeadingTimestamp_since1970"]) or _timestamp_ms(row["deviceMotionTimestamp_since1970"]),
        },
        "motion": {
            "acceleration": {
                "x": _as_float(row["deviceMotionUserAccelerationX"]),
                "y": _as_float(row["deviceMotionUserAccelerationY"]),
                "z": _as_float(row["deviceMotionUserAccelerationZ"]),
            },
            "accelerationIncludingGravity": {
                "x": _as_float(row["accelerometerAccelerationX"]),
                "y": _as_float(row["accelerometerAccelerationY"]),
                "z": _as_float(row["accelerometerAccelerationZ"]),
            },
            "gravity": {
                "x": _as_float(row["deviceMotionGravityX"]),
                "y": _as_float(row["deviceMotionGravityY"]),
                "z": _as_float(row["deviceMotionGravityZ"]),
            },
            "rotationRate": {
                "alpha": _degrees_per_second(_as_float(row["deviceMotionRotationRateZ"])),
                "beta": _degrees_per_second(_as_float(row["deviceMotionRotationRateX"])),
                "gamma": _degrees_per_second(_as_float(row["deviceMotionRotationRateY"])),
            },
            "timestamp": _timestamp_ms(row["deviceMotionTimestamp_since1970"]),
        },
        "battery": {
            "state": _as_int(row["batteryState"]),
            "level": _as_float(row["batteryLevel"]),
            "timestamp": _timestamp_ms(row["batteryTimeStamp_since1970"]),
        },
    }


def sample_from_line(line: str, src_ip: str, src_port: int) -> dict[str, Any] | None:
    fields = next(csv.reader(StringIO(line)), [])
    return sample_from_fields([part.strip() for part in fields], src_ip=src_ip, src_port=src_port)


class SensorLogSocketThread(threading.Thread):
    def __init__(
        self,
        on_sample: Callable[[dict[str, Any]], None],
        on_packet: Callable[[int, str, int], None],
        on_parse_error: Callable[[], None],
        on_buffer: Callable[[int], None],
        host: str,
        port: int,
    ):
        super().__init__(daemon=True)
        self.on_sample = on_sample
        self.on_packet = on_packet
        self.on_parse_error = on_parse_error
        self.on_buffer = on_buffer
        self.host = host
        self.port = port
        self.reassembler = LineReassembler()
        self.running = threading.Event()
        self.running.set()
        self.sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self.sock.bind((host, port))
        self.sock.settimeout(0.5)

    def run(self) -> None:
        while self.running.is_set():
            try:
                data, (src_ip, src_port) = self.sock.recvfrom(65535)
            except TimeoutError:
                continue
            except OSError:
                break

            self.on_packet(len(data), src_ip, src_port)
            text = data.decode("utf-8", errors="replace")
            lines = self.reassembler.feed(text)
            self.on_buffer(self.reassembler.buffered_bytes)
            for line in lines:
                sample = sample_from_line(line, src_ip=src_ip, src_port=src_port)
                if sample is None:
                    self.on_parse_error()
                    continue
                self.on_sample(sample)

    def stop(self) -> None:
        self.running.clear()
        self.sock.close()


class SensorLogProtocol(asyncio.DatagramProtocol):
    def __init__(
        self,
        on_sample: Callable[[dict[str, Any]], None],
        on_packet: Callable[[int, str, int], None],
        on_parse_error: Callable[[], None],
        on_buffer: Callable[[int], None],
    ):
        self.on_sample = on_sample
        self.on_packet = on_packet
        self.on_parse_error = on_parse_error
        self.on_buffer = on_buffer
        self.buffers: dict[tuple[str, int], LineReassembler] = {}

    def datagram_received(self, data: bytes, addr: tuple[str, int]) -> None:
        self.on_packet(len(data), addr[0], addr[1])
        text = data.decode("utf-8", errors="replace")
        key = (addr[0], addr[1])
        reassembler = self.buffers.setdefault(key, LineReassembler())
        for line in reassembler.feed(text):
            sample = sample_from_line(line, src_ip=addr[0], src_port=addr[1])
            if sample is None:
                self.on_parse_error()
                continue
            self.on_sample(sample)
        self.on_buffer(sum(value.buffered_bytes for value in self.buffers.values()))


@dataclass
class SensorLogHub:
    latest: dict[str, Any] | None = None
    sample_count: int = 0
    packet_count: int = 0
    byte_count: int = 0
    parse_error_count: int = 0
    dropped_count: int = 0
    last_packet_at: int | None = None
    last_packet_source: dict[str, Any] | None = None
    buffered_bytes: int = 0
    error: str | None = None
    subscribers: set[asyncio.Queue[dict[str, Any]]] = field(default_factory=set)
    loop: asyncio.AbstractEventLoop | None = None
    thread: SensorLogSocketThread | None = None
    transport: asyncio.DatagramTransport | None = None

    async def start(self, host: str, port: int) -> None:
        if self.thread is not None or self.transport is not None:
            return
        self.loop = asyncio.get_running_loop()
        try:
            self.thread = SensorLogSocketThread(
                on_sample=self.publish_from_thread,
                on_packet=self.record_packet,
                on_parse_error=self.record_parse_error,
                on_buffer=self.record_buffered_bytes,
                host=host,
                port=port,
            )
            self.thread.start()
            self.error = None
        except OSError as exc:
            self.error = str(exc)
            self.thread = None

    def stop(self) -> None:
        if self.thread is not None:
            self.thread.stop()
            self.thread = None
        if self.transport is not None:
            self.transport.close()
            self.transport = None

    def publish_from_thread(self, sample: dict[str, Any]) -> None:
        if self.loop is None:
            return
        self.loop.call_soon_threadsafe(self.publish, sample)

    def publish(self, sample: dict[str, Any]) -> None:
        self.latest = sample
        self.sample_count += 1
        for queue in list(self.subscribers):
            try:
                queue.put_nowait(sample)
            except asyncio.QueueFull:
                self.dropped_count += 1

    def record_packet(self, byte_count: int, src_ip: str, src_port: int) -> None:
        self.packet_count += 1
        self.byte_count += byte_count
        self.last_packet_at = round(datetime.now(UTC).timestamp() * 1000)
        self.last_packet_source = {"ip": src_ip, "port": src_port}

    def record_parse_error(self) -> None:
        self.parse_error_count += 1

    def record_buffered_bytes(self, buffered_bytes: int) -> None:
        self.buffered_bytes = buffered_bytes

    def subscribe(self) -> asyncio.Queue[dict[str, Any]]:
        queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=4)
        self.subscribers.add(queue)
        if self.latest is not None:
            queue.put_nowait(self.latest)
        return queue

    def unsubscribe(self, queue: asyncio.Queue[dict[str, Any]]) -> None:
        self.subscribers.discard(queue)

    def status(self, host: str, port: int) -> dict[str, Any]:
        return {
            "enabled": self.thread is not None or self.transport is not None,
            "udpHost": host,
            "udpPort": port,
            "sampleCount": self.sample_count,
            "packetCount": self.packet_count,
            "byteCount": self.byte_count,
            "parseErrorCount": self.parse_error_count,
            "droppedCount": self.dropped_count,
            "subscriberCount": len(self.subscribers),
            "lastPacketAt": self.last_packet_at,
            "lastPacketSource": self.last_packet_source,
            "bufferedBytes": self.buffered_bytes,
            "latestReceivedAt": self.latest["receivedAt"] if self.latest else None,
            "latestSource": self.latest["source"] if self.latest else None,
            "error": self.error,
        }
