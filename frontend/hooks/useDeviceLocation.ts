"use client";

import { useCallback, useEffect, useState } from "react";
import type { Coordinates, DebugEvent, GeoDiagnostics } from "@/types";

type AddEvent = (source: string, message: string, level?: DebugEvent["level"], data?: Record<string, unknown>) => void;

export const fallbackLocation: Coordinates = { lat: 43.6426, lon: -79.3871 };

const fallbackDiagnostics: GeoDiagnostics = {
  ...fallbackLocation,
  accuracy: null,
  altitude: null,
  altitudeAccuracy: null,
  speed: null,
  heading: null,
  timestamp: null,
  status: "Location idle.",
  source: "fallback"
};

function diagnosticsFromPosition(position: GeolocationPosition, status: string): GeoDiagnostics {
  return {
    lat: position.coords.latitude,
    lon: position.coords.longitude,
    accuracy: position.coords.accuracy,
    altitude: position.coords.altitude,
    altitudeAccuracy: position.coords.altitudeAccuracy,
    speed: position.coords.speed,
    heading: position.coords.heading,
    timestamp: position.timestamp,
    status,
    source: "gps"
  };
}

export function useDeviceLocation(active: boolean, addEvent?: AddEvent) {
  const [location, setLocation] = useState<Coordinates>(fallbackLocation);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [status, setStatus] = useState("Location idle.");
  const [diagnostics, setDiagnostics] = useState<GeoDiagnostics>(fallbackDiagnostics);

  const requestLocation = useCallback(async () => {
    setStatus("Requesting GPS...");
    setDiagnostics((current) => ({ ...current, status: "Requesting GPS." }));
    addEvent?.("location", "Requesting geolocation permission.");
    if (!("geolocation" in navigator)) {
      setStatus("GPS is not supported. Using mock Toronto location.");
      setDiagnostics({ ...fallbackDiagnostics, status: "GPS is not supported. Using mock Toronto location.", timestamp: Date.now() });
      addEvent?.("location", "Geolocation is not supported. Using fallback.", "warn");
      return fallbackLocation;
    }

    return new Promise<Coordinates>((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const next = { lat: position.coords.latitude, lon: position.coords.longitude };
          setLocation(next);
          setAccuracy(position.coords.accuracy);
          setStatus("GPS locked.");
          setDiagnostics(diagnosticsFromPosition(position, "GPS locked."));
          addEvent?.("location", "GPS lock acquired.", "info", { accuracy: position.coords.accuracy });
          resolve(next);
        },
        (error) => {
          setStatus("Location permission denied. Using mock Toronto location.");
          setDiagnostics({ ...fallbackDiagnostics, status: "Location permission denied. Using mock Toronto location.", timestamp: Date.now() });
          addEvent?.("location", "Geolocation request failed. Using fallback.", "warn", { code: error.code, message: error.message });
          resolve(fallbackLocation);
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 5000 }
      );
    });
  }, [addEvent]);

  useEffect(() => {
    if (!active || !("geolocation" in navigator)) return;
    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        setLocation({ lat: position.coords.latitude, lon: position.coords.longitude });
        setAccuracy(position.coords.accuracy);
        setStatus("GPS tracking.");
        setDiagnostics(diagnosticsFromPosition(position, "GPS tracking."));
      },
      (error) => {
        setStatus("GPS updates paused.");
        setDiagnostics((current) => ({ ...current, status: "GPS updates paused.", timestamp: Date.now() }));
        addEvent?.("location", "GPS watch update failed.", "warn", { code: error.code, message: error.message });
      },
      { enableHighAccuracy: true, maximumAge: 5000 }
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [active, addEvent]);

  return { location, accuracy, status, diagnostics, requestLocation };
}
