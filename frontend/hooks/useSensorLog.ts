"use client";

import { useEffect, useMemo, useState } from "react";
import { getApiBaseUrl, getApiWebSocketUrl } from "@/lib/apiBase";
import { normalizeHeading } from "@/lib/geo";
import type { Coordinates, DebugEvent, GeoDiagnostics, MotionDiagnostics, OrientationDiagnostics, SensorLogSample, SensorLogStatus } from "@/types";

type AddEvent = (source: string, message: string, level?: DebugEvent["level"], data?: Record<string, unknown>) => void;

type SensorLogState = {
  sample: SensorLogSample | null;
  status: SensorLogStatus | null;
  connectionStatus: string;
  location: Coordinates | null;
  accuracy: number | null;
  heading: number | null;
  locationDiagnostics: GeoDiagnostics | null;
  orientationDiagnostics: OrientationDiagnostics | null;
  motionDiagnostics: MotionDiagnostics | null;
};

function getSensorLogWsUrl() {
  return getApiWebSocketUrl("/api/sensorlog/ws");
}

function toLocationDiagnostics(sample: SensorLogSample): GeoDiagnostics {
  return {
    lat: sample.location.lat,
    lon: sample.location.lon,
    accuracy: sample.location.accuracy,
    altitude: sample.location.altitude,
    altitudeAccuracy: sample.location.altitudeAccuracy,
    speed: sample.location.speed,
    heading: sample.location.course,
    timestamp: sample.location.timestamp ?? sample.receivedAt,
    status: `SensorLog sample ${sample.sample ?? ""}`.trim(),
    source: "sensorlog"
  };
}

function toOrientationDiagnostics(sample: SensorLogSample): OrientationDiagnostics {
  const heading = normalizeHeading(sample.orientation.heading ?? sample.orientation.yaw ?? 0);
  return {
    heading,
    alpha: normalizeHeading(360 - heading),
    beta: sample.orientation.pitch,
    gamma: sample.orientation.roll,
    absolute: true,
    webkitCompassHeading: sample.orientation.trueHeading,
    manual: false,
    calibrationOffset: 0,
    timestamp: sample.orientation.timestamp ?? sample.receivedAt,
    status: "SensorLog orientation active."
  };
}

function toMotionDiagnostics(sample: SensorLogSample): MotionDiagnostics {
  return {
    acceleration: sample.motion.acceleration,
    accelerationIncludingGravity: sample.motion.accelerationIncludingGravity,
    rotationRate: sample.motion.rotationRate,
    interval: null,
    timestamp: sample.motion.timestamp ?? sample.receivedAt,
    status: "SensorLog motion active.",
    supported: true
  };
}

export function useSensorLog(enabled: boolean, addEvent?: AddEvent): SensorLogState {
  const [sample, setSample] = useState<SensorLogSample | null>(null);
  const [status, setStatus] = useState<SensorLogStatus | null>(null);
  const [connectionStatus, setConnectionStatus] = useState("SensorLog idle.");

  useEffect(() => {
    if (!enabled) {
      setConnectionStatus("SensorLog idle.");
      return;
    }

    let cancelled = false;
    let reconnectTimer: number | undefined;
    let socket: WebSocket | null = null;

    const refreshStatus = async () => {
      try {
        const response = await fetch(`${getApiBaseUrl()}/api/sensorlog/status`, { cache: "no-store" });
        if (!response.ok) throw new Error(`Status ${response.status}`);
        const payload = (await response.json()) as SensorLogStatus;
        if (!cancelled) {
          setStatus(payload);
          if (payload.error) setConnectionStatus(`SensorLog UDP error: ${payload.error}`);
          else if (payload.packetCount > 0 && payload.sampleCount === 0) setConnectionStatus("SensorLog packets received; waiting for a parseable sample.");
        }
      } catch {
        if (!cancelled) setConnectionStatus("SensorLog backend unavailable.");
      }
    };

    const connect = () => {
      if (cancelled) return;
      setConnectionStatus("Connecting to SensorLog relay...");
      socket = new WebSocket(getSensorLogWsUrl());
      socket.onopen = () => {
        setConnectionStatus("Waiting for SensorLog samples.");
        addEvent?.("sensorlog", "SensorLog relay connected.");
      };
      socket.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data) as SensorLogSample;
          setSample(payload);
          setConnectionStatus("SensorLog active.");
        } catch {
          setConnectionStatus("SensorLog sample parse failed.");
          addEvent?.("sensorlog", "SensorLog sample parse failed.", "warn");
        }
      };
      socket.onerror = () => {
        setConnectionStatus("SensorLog relay error.");
        addEvent?.("sensorlog", "SensorLog relay socket error.", "warn");
      };
      socket.onclose = () => {
        if (cancelled) return;
        setConnectionStatus("SensorLog relay disconnected. Retrying...");
        reconnectTimer = window.setTimeout(connect, 1200);
      };
    };

    void refreshStatus();
    connect();
    const statusTimer = window.setInterval(refreshStatus, 2500);

    return () => {
      cancelled = true;
      window.clearInterval(statusTimer);
      if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer);
      socket?.close();
    };
  }, [addEvent, enabled]);

  return useMemo(() => {
    const locationDiagnostics = sample ? toLocationDiagnostics(sample) : null;
    const orientationDiagnostics = sample ? toOrientationDiagnostics(sample) : null;
    const motionDiagnostics = sample ? toMotionDiagnostics(sample) : null;
    return {
      sample,
      status,
      connectionStatus,
      location: sample ? { lat: sample.location.lat, lon: sample.location.lon } : null,
      accuracy: sample?.location.accuracy ?? null,
      heading: orientationDiagnostics?.heading ?? null,
      locationDiagnostics,
      orientationDiagnostics,
      motionDiagnostics
    };
  }, [connectionStatus, sample, status]);
}
