"use client";

import { useEffect, useRef, useState } from "react";
import type { CameraDiagnostics, DebugEvent } from "@/types";

type CameraState = "idle" | "loading" | "live" | "denied" | "unavailable" | "insecure";
type AddEvent = (source: string, message: string, level?: DebugEvent["level"], data?: Record<string, unknown>) => void;

type Props = {
  active: boolean;
  onStatus: (status: string) => void;
  onDiagnostics: (diagnostics: CameraDiagnostics) => void;
  addEvent?: AddEvent;
};

function messageForState(state: CameraState) {
  switch (state) {
    case "loading":
      return "Starting rear camera...";
    case "live":
      return "Rear camera live.";
    case "denied":
      return "Camera blocked. Map-only scan is active.";
    case "insecure":
      return "Camera needs HTTPS on phones. Map-only scan is active.";
    case "unavailable":
      return "Camera unavailable. Map-only scan is active.";
    default:
      return "";
  }
}

function cameraDiagnostics(state: CameraState, status: string, video?: HTMLVideoElement | null, track?: MediaStreamTrack | null): CameraDiagnostics {
  const settings = track?.getSettings();
  return {
    state,
    label: track?.label || null,
    readyState: video?.readyState ?? null,
    paused: video?.paused ?? null,
    muted: video?.muted ?? null,
    dimensions: {
      width: video?.videoWidth || settings?.width || null,
      height: video?.videoHeight || settings?.height || null
    },
    settings: {
      facingMode: settings?.facingMode,
      width: settings?.width,
      height: settings?.height,
      frameRate: settings?.frameRate,
      aspectRatio: settings?.aspectRatio
    },
    timestamp: Date.now(),
    status
  };
}

async function requestCameraStream() {
  const preferredConstraints: MediaStreamConstraints = {
    video: {
      facingMode: { ideal: "environment" },
      width: { ideal: 1280 },
      height: { ideal: 720 }
    },
    audio: false
  };

  try {
    return await navigator.mediaDevices.getUserMedia(preferredConstraints);
  } catch (error) {
    const name = error instanceof DOMException ? error.name : "";
    if (name !== "OverconstrainedError" && name !== "NotFoundError") throw error;
    return navigator.mediaDevices.getUserMedia({ video: true, audio: false });
  }
}

export function CameraFeed({ active, onStatus, onDiagnostics, addEvent }: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [state, setState] = useState<CameraState>("idle");

  useEffect(() => {
    if (!active) return;

    let cancelled = false;

    async function startCamera() {
      if (!window.isSecureContext) {
        setState("insecure");
        onStatus(messageForState("insecure"));
        onDiagnostics(cameraDiagnostics("insecure", messageForState("insecure")));
        addEvent?.("camera", "Camera blocked by insecure context.", "warn");
        return;
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        setState("unavailable");
        onStatus(messageForState("unavailable"));
        onDiagnostics(cameraDiagnostics("unavailable", messageForState("unavailable")));
        addEvent?.("camera", "getUserMedia is unavailable.", "warn");
        return;
      }

      setState("loading");
      onStatus(messageForState("loading"));
      onDiagnostics(cameraDiagnostics("loading", messageForState("loading")));
      addEvent?.("camera", "Requesting rear camera stream.");

      try {
        const stream = await requestCameraStream();

        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
        setState("live");
        onStatus(messageForState("live"));
        const track = stream.getVideoTracks()[0] ?? null;
        onDiagnostics(cameraDiagnostics("live", messageForState("live"), videoRef.current, track));
        addEvent?.("camera", "Rear camera stream is live.", "info", {
          label: track?.label,
          settings: cameraDiagnostics("live", messageForState("live"), videoRef.current, track).settings
        });
      } catch (error) {
        const name = error instanceof DOMException ? error.name : "";
        const nextState = name === "NotAllowedError" || name === "SecurityError" ? "denied" : "unavailable";
        setState(nextState);
        onStatus(messageForState(nextState));
        onDiagnostics(cameraDiagnostics(nextState, messageForState(nextState)));
        addEvent?.("camera", "Camera request failed.", nextState === "denied" ? "warn" : "error", { name });
      }
    }

    void startCamera();

    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    };
  }, [active, addEvent, onDiagnostics, onStatus]);

  return (
    <div className="absolute inset-0 bg-slate-950">
      <video
        ref={videoRef}
        className={`h-full w-full object-cover transition-opacity duration-500 ${state === "live" ? "opacity-100" : "opacity-0"}`}
        autoPlay
        muted
        playsInline
        aria-label="Rear camera feed"
      />
      {state !== "live" ? (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-950">
          <div className="mx-6 max-w-xs rounded-lg border border-white/10 bg-black/45 px-4 py-3 text-center text-sm font-semibold text-cyan-50">
            {messageForState(state) || "Camera ready."}
          </div>
        </div>
      ) : null}
    </div>
  );
}
