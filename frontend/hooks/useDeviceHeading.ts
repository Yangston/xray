"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { normalizeHeading } from "@/lib/geo";
import type { DebugEvent, OrientationDiagnostics } from "@/types";

type AddEvent = (source: string, message: string, level?: DebugEvent["level"], data?: Record<string, unknown>) => void;

type DeviceOrientationEventWithCompass = DeviceOrientationEvent & {
  webkitCompassHeading?: number;
};

type DeviceOrientationEventConstructorWithPermission = typeof DeviceOrientationEvent & {
  requestPermission?: () => Promise<"granted" | "denied">;
};

export function useDeviceHeading(active: boolean, addEvent?: AddEvent) {
  const [heading, setHeading] = useState(0);
  const [status, setStatus] = useState("Compass idle.");
  const [manual, setManual] = useState(false);
  const [diagnostics, setDiagnostics] = useState<OrientationDiagnostics>({
    heading: 0,
    alpha: null,
    beta: null,
    gamma: null,
    absolute: null,
    webkitCompassHeading: null,
    manual: false,
    calibrationOffset: 0,
    timestamp: null,
    status: "Compass idle."
  });
  const offsetRef = useRef(0);
  const lastLogRef = useRef(0);
  const hasSampleRef = useRef(false);

  const requestHeading = useCallback(async () => {
    setStatus("Requesting compass...");
    setDiagnostics((current) => ({ ...current, status: "Requesting compass." }));
    addEvent?.("orientation", "Requesting compass/orientation permission.");
    if (typeof window === "undefined" || typeof DeviceOrientationEvent === "undefined") {
      setManual(true);
      setStatus("Compass is not supported. Manual heading enabled.");
      setDiagnostics((current) => ({ ...current, manual: true, status: "Compass is not supported. Manual heading enabled.", timestamp: Date.now() }));
      addEvent?.("orientation", "DeviceOrientationEvent is unavailable. Manual heading enabled.", "warn");
      return;
    }

    const orientationConstructor = DeviceOrientationEvent as DeviceOrientationEventConstructorWithPermission;
    if (typeof orientationConstructor.requestPermission === "function") {
      try {
        const permission = await orientationConstructor.requestPermission();
        if (permission !== "granted") {
          setManual(true);
          setStatus("Compass permission denied. Manual heading enabled.");
          setDiagnostics((current) => ({ ...current, manual: true, status: "Compass permission denied. Manual heading enabled.", timestamp: Date.now() }));
          addEvent?.("orientation", "Compass permission denied. Manual heading enabled.", "warn");
          return;
        }
        addEvent?.("orientation", "Compass permission granted.");
      } catch {
        setManual(true);
        setStatus("Compass permission failed. Manual heading enabled.");
        setDiagnostics((current) => ({ ...current, manual: true, status: "Compass permission failed. Manual heading enabled.", timestamp: Date.now() }));
        addEvent?.("orientation", "Compass permission request failed. Manual heading enabled.", "warn");
        return;
      }
    }
  }, [addEvent]);

  useEffect(() => {
    if (!active) return;
    const handleOrientation = (event: DeviceOrientationEventWithCompass) => {
      const rawHeading =
        typeof event.webkitCompassHeading === "number"
          ? event.webkitCompassHeading
          : typeof event.alpha === "number"
            ? 360 - event.alpha
            : null;
      if (rawHeading === null || Number.isNaN(rawHeading)) return;
      const normalized = normalizeHeading(rawHeading + offsetRef.current);
      hasSampleRef.current = true;
      setManual(false);
      setHeading(normalized);
      setStatus("Compass active.");
      setDiagnostics({
        heading: normalized,
        alpha: event.alpha ?? null,
        beta: event.beta ?? null,
        gamma: event.gamma ?? null,
        absolute: event.absolute ?? null,
        webkitCompassHeading: event.webkitCompassHeading ?? null,
        manual: false,
        calibrationOffset: offsetRef.current,
        timestamp: Date.now(),
        status: "Compass active."
      });
      if (Date.now() - lastLogRef.current > 5000) {
        lastLogRef.current = Date.now();
        addEvent?.("orientation", "Orientation sample received.", "info", { heading: Math.round(normalized) });
      }
    };

    window.addEventListener("deviceorientationabsolute", handleOrientation as EventListener, true);
    window.addEventListener("deviceorientation", handleOrientation as EventListener, true);
    const fallbackTimer = window.setTimeout(() => {
      setManual((current) => current || !hasSampleRef.current);
    }, 1800);

    return () => {
      window.clearTimeout(fallbackTimer);
      window.removeEventListener("deviceorientationabsolute", handleOrientation as EventListener, true);
      window.removeEventListener("deviceorientation", handleOrientation as EventListener, true);
    };
  }, [active, addEvent]);

  const setManualHeading = (value: number) => {
    const normalized = normalizeHeading(value);
    setManual(true);
    setHeading(normalized);
    setDiagnostics((current) => ({
      ...current,
      heading: normalized,
      manual: true,
      calibrationOffset: offsetRef.current,
      timestamp: Date.now(),
      status: "Manual heading enabled."
    }));
    addEvent?.("orientation", "Manual heading set.", "info", { heading: Math.round(normalized) });
  };

  const resetHeading = () => {
    offsetRef.current = normalizeHeading(-heading);
    setHeading(0);
    setStatus("Heading reset to forward.");
    setDiagnostics((current) => ({
      ...current,
      heading: 0,
      calibrationOffset: offsetRef.current,
      timestamp: Date.now(),
      status: "Heading reset to forward."
    }));
    addEvent?.("orientation", "Heading calibrated to forward.", "info", { offset: offsetRef.current });
  };

  return { heading, status, manual, diagnostics, requestHeading, setManualHeading, resetHeading };
}
