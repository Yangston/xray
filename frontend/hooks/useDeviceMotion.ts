"use client";

import { useEffect, useRef, useState } from "react";
import type { DebugEvent, MotionDiagnostics } from "@/types";

type AddEvent = (source: string, message: string, level?: DebugEvent["level"], data?: Record<string, unknown>) => void;

const emptyVector = { x: null, y: null, z: null };
const emptyRotation = { alpha: null, beta: null, gamma: null };

export const initialMotionDiagnostics: MotionDiagnostics = {
  acceleration: emptyVector,
  accelerationIncludingGravity: emptyVector,
  rotationRate: emptyRotation,
  interval: null,
  timestamp: null,
  status: "Motion idle.",
  supported: false
};

export function useDeviceMotion(active: boolean, addEvent?: AddEvent) {
  const [motion, setMotion] = useState<MotionDiagnostics>(initialMotionDiagnostics);
  const lastLogRef = useRef(0);

  useEffect(() => {
    if (!active) return;
    if (typeof window === "undefined" || typeof DeviceMotionEvent === "undefined") {
      setMotion((current) => ({ ...current, status: "Motion sensors unavailable.", supported: false }));
      addEvent?.("motion", "DeviceMotionEvent is unavailable.", "warn");
      return;
    }

    addEvent?.("motion", "Listening for motion sensor updates.");
    const handleMotion = (event: DeviceMotionEvent) => {
      const next: MotionDiagnostics = {
        acceleration: {
          x: event.acceleration?.x ?? null,
          y: event.acceleration?.y ?? null,
          z: event.acceleration?.z ?? null
        },
        accelerationIncludingGravity: {
          x: event.accelerationIncludingGravity?.x ?? null,
          y: event.accelerationIncludingGravity?.y ?? null,
          z: event.accelerationIncludingGravity?.z ?? null
        },
        rotationRate: {
          alpha: event.rotationRate?.alpha ?? null,
          beta: event.rotationRate?.beta ?? null,
          gamma: event.rotationRate?.gamma ?? null
        },
        interval: event.interval ?? null,
        timestamp: Date.now(),
        status: "Motion active.",
        supported: true
      };
      setMotion(next);
      if (Date.now() - lastLogRef.current > 5000) {
        lastLogRef.current = Date.now();
        addEvent?.("motion", "Motion sample received.", "info", {
          interval: next.interval,
          rotationRate: next.rotationRate
        });
      }
    };

    window.addEventListener("devicemotion", handleMotion, true);
    return () => window.removeEventListener("devicemotion", handleMotion, true);
  }, [active, addEvent]);

  return motion;
}
