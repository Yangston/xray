"use client";

import { Activity, Camera, Clipboard, Compass, Cpu, Download, MapPin, RotateCcw, Satellite, X, Zap } from "lucide-react";
import { useMemo, useState } from "react";
import type { CameraDiagnostics, DebugEvent, GeoDiagnostics, MotionDiagnostics, OrientationDiagnostics, PlacesDiagnostics, RuntimeDiagnostics } from "@/types";

type Props = {
  open: boolean;
  onClose: () => void;
  snapshot: {
    location: GeoDiagnostics;
    orientation: OrientationDiagnostics;
    motion: MotionDiagnostics;
    camera: CameraDiagnostics;
    runtime: RuntimeDiagnostics | null;
    places: PlacesDiagnostics;
    events: DebugEvent[];
  };
  onClearEvents: () => void;
};

const tabs = [
  { id: "location", label: "Location", icon: MapPin },
  { id: "orientation", label: "Orientation", icon: Compass },
  { id: "motion", label: "Motion", icon: Activity },
  { id: "camera", label: "Camera", icon: Camera },
  { id: "runtime", label: "Runtime", icon: Cpu },
  { id: "places", label: "Places", icon: Satellite },
  { id: "events", label: "Log", icon: Zap }
] as const;

type TabId = (typeof tabs)[number]["id"];

function valueText(value: unknown) {
  if (value === null || value === undefined || value === "") return "unavailable";
  if (typeof value === "number") return Number.isFinite(value) ? value.toFixed(Math.abs(value) >= 100 ? 0 : 3) : "unavailable";
  if (typeof value === "boolean") return value ? "yes" : "no";
  return String(value);
}

function Field({ label, value }: { label: string; value: unknown }) {
  return (
    <div className="min-w-0 rounded-md border border-white/10 bg-white/[0.06] px-3 py-2">
      <dt className="truncate text-[10px] font-black uppercase tracking-normal text-cyan-100/55">{label}</dt>
      <dd className="mt-1 break-words text-xs font-bold text-cyan-50">{valueText(value)}</dd>
    </div>
  );
}

function timestampText(timestamp: number | null | undefined) {
  if (!timestamp) return "no sample";
  return new Date(timestamp).toLocaleTimeString();
}

export function DiagnosticsDrawer({ open, onClose, snapshot, onClearEvents }: Props) {
  const [activeTab, setActiveTab] = useState<TabId>("location");
  const [copyStatus, setCopyStatus] = useState("");
  const exportJson = useMemo(() => JSON.stringify(snapshot, null, 2), [snapshot]);

  if (!open) return null;

  const copySnapshot = async () => {
    try {
      await navigator.clipboard.writeText(exportJson);
      setCopyStatus("Copied diagnostics JSON.");
    } catch {
      setCopyStatus("Clipboard unavailable.");
    }
  };

  const downloadSnapshot = () => {
    const blob = new Blob([exportJson], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `place-lens-diagnostics-${new Date().toISOString().replaceAll(":", "-")}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const renderFields = () => {
    switch (activeTab) {
      case "location":
        return (
          <>
            <Field label="Status" value={snapshot.location.status} />
            <Field label="Source" value={snapshot.location.source} />
            <Field label="Latitude" value={snapshot.location.lat} />
            <Field label="Longitude" value={snapshot.location.lon} />
            <Field label="Accuracy m" value={snapshot.location.accuracy} />
            <Field label="Altitude m" value={snapshot.location.altitude} />
            <Field label="Alt accuracy" value={snapshot.location.altitudeAccuracy} />
            <Field label="Speed m/s" value={snapshot.location.speed} />
            <Field label="GPS heading" value={snapshot.location.heading} />
            <Field label="Updated" value={timestampText(snapshot.location.timestamp)} />
          </>
        );
      case "orientation":
        return (
          <>
            <Field label="Status" value={snapshot.orientation.status} />
            <Field label="Heading" value={snapshot.orientation.heading} />
            <Field label="Manual" value={snapshot.orientation.manual} />
            <Field label="Offset" value={snapshot.orientation.calibrationOffset} />
            <Field label="Alpha" value={snapshot.orientation.alpha} />
            <Field label="Beta" value={snapshot.orientation.beta} />
            <Field label="Gamma" value={snapshot.orientation.gamma} />
            <Field label="Absolute" value={snapshot.orientation.absolute} />
            <Field label="WebKit heading" value={snapshot.orientation.webkitCompassHeading} />
            <Field label="Updated" value={timestampText(snapshot.orientation.timestamp)} />
          </>
        );
      case "motion":
        return (
          <>
            <Field label="Status" value={snapshot.motion.status} />
            <Field label="Supported" value={snapshot.motion.supported} />
            <Field label="Accel X" value={snapshot.motion.acceleration.x} />
            <Field label="Accel Y" value={snapshot.motion.acceleration.y} />
            <Field label="Accel Z" value={snapshot.motion.acceleration.z} />
            <Field label="Gravity X" value={snapshot.motion.accelerationIncludingGravity.x} />
            <Field label="Gravity Y" value={snapshot.motion.accelerationIncludingGravity.y} />
            <Field label="Gravity Z" value={snapshot.motion.accelerationIncludingGravity.z} />
            <Field label="Rot alpha" value={snapshot.motion.rotationRate.alpha} />
            <Field label="Rot beta" value={snapshot.motion.rotationRate.beta} />
            <Field label="Rot gamma" value={snapshot.motion.rotationRate.gamma} />
            <Field label="Interval ms" value={snapshot.motion.interval} />
          </>
        );
      case "camera":
        return (
          <>
            <Field label="Status" value={snapshot.camera.status} />
            <Field label="State" value={snapshot.camera.state} />
            <Field label="Track label" value={snapshot.camera.label} />
            <Field label="Ready state" value={snapshot.camera.readyState} />
            <Field label="Paused" value={snapshot.camera.paused} />
            <Field label="Muted" value={snapshot.camera.muted} />
            <Field label="Width" value={snapshot.camera.dimensions.width} />
            <Field label="Height" value={snapshot.camera.dimensions.height} />
            <Field label="Facing" value={snapshot.camera.settings.facingMode} />
            <Field label="Frame rate" value={snapshot.camera.settings.frameRate} />
            <Field label="Aspect" value={snapshot.camera.settings.aspectRatio} />
            <Field label="Updated" value={timestampText(snapshot.camera.timestamp)} />
          </>
        );
      case "runtime":
        return (
          <>
            <Field label="Secure context" value={snapshot.runtime?.secureContext} />
            <Field label="Online" value={snapshot.runtime?.online} />
            <Field label="Viewport" value={snapshot.runtime ? `${snapshot.runtime.viewport.width} x ${snapshot.runtime.viewport.height}` : null} />
            <Field label="DPR" value={snapshot.runtime?.devicePixelRatio} />
            <Field label="Network" value={snapshot.runtime?.connection.effectiveType} />
            <Field label="Downlink" value={snapshot.runtime?.connection.downlink} />
            <Field label="RTT" value={snapshot.runtime?.connection.rtt} />
            <Field label="Save data" value={snapshot.runtime?.connection.saveData} />
            <Field label="API base" value={snapshot.runtime?.apiBaseUrl} />
            <Field label="User agent" value={snapshot.runtime?.userAgent} />
          </>
        );
      case "places":
        return (
          <>
            <Field label="Status" value={snapshot.places.status} />
            <Field label="Source" value={snapshot.places.source} />
            <Field label="Loading" value={snapshot.places.loading} />
            <Field label="Count" value={snapshot.places.count} />
            <Field label="Radius m" value={snapshot.places.radiusMeters} />
            <Field label="Duration ms" value={snapshot.places.lastRequestDurationMs} />
            <Field label="Message" value={snapshot.places.message} />
            <Field label="Error" value={snapshot.places.error} />
            <Field label="Best" value={snapshot.places.bestCandidate?.name} />
            <Field label="Confidence" value={snapshot.places.bestCandidate?.confidence} />
            <Field label="Bearing" value={snapshot.places.bestCandidate?.bearing} />
            <Field label="Distance m" value={snapshot.places.bestCandidate?.distanceMeters} />
          </>
        );
      case "events":
        return null;
    }
  };

  return (
    <aside className="fixed inset-y-0 right-0 z-50 flex w-full max-w-[520px] flex-col border-l border-cyan-100/20 bg-slate-950/95 text-white shadow-2xl backdrop-blur-xl">
      <header className="border-b border-white/10 px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-[0.22em] text-scanner-lime">Diagnostics</p>
            <h2 className="truncate text-xl font-black">Field console data</h2>
          </div>
          <button type="button" onClick={onClose} className="grid size-10 place-items-center rounded-md border border-white/10 bg-white/10" aria-label="Close diagnostics">
            <X size={18} />
          </button>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          <button type="button" onClick={copySnapshot} className="flex items-center justify-center gap-2 rounded-md bg-cyan-300 px-3 py-2 text-xs font-black text-slate-950">
            <Clipboard size={15} /> Copy
          </button>
          <button type="button" onClick={downloadSnapshot} className="flex items-center justify-center gap-2 rounded-md border border-white/10 bg-white/10 px-3 py-2 text-xs font-black text-cyan-50">
            <Download size={15} /> Export
          </button>
          <button type="button" onClick={onClearEvents} className="flex items-center justify-center gap-2 rounded-md border border-white/10 bg-white/10 px-3 py-2 text-xs font-black text-cyan-50">
            <RotateCcw size={15} /> Clear
          </button>
        </div>
        {copyStatus ? <p className="mt-2 text-xs text-cyan-100/75">{copyStatus}</p> : null}
      </header>

      <nav className="flex gap-1 overflow-x-auto border-b border-white/10 px-3 py-2">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex shrink-0 items-center gap-2 rounded-md px-3 py-2 text-xs font-black ${active ? "bg-cyan-300 text-slate-950" : "bg-white/[0.06] text-cyan-50/80"}`}
            >
              <Icon size={14} /> {tab.label}
            </button>
          );
        })}
      </nav>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {activeTab === "events" ? (
          <div className="space-y-2">
            {snapshot.events.length === 0 ? <p className="rounded-md bg-white/[0.06] p-3 text-sm text-cyan-50/70">No events logged yet.</p> : null}
            {snapshot.events.map((event) => (
              <article key={event.id} className="rounded-md border border-white/10 bg-white/[0.06] p-3">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs font-black uppercase text-cyan-100">{event.source}</p>
                  <span className={`rounded px-2 py-1 text-[10px] font-black uppercase ${event.level === "error" ? "bg-rose-300 text-slate-950" : event.level === "warn" ? "bg-amber-300 text-slate-950" : "bg-cyan-300 text-slate-950"}`}>
                    {event.level}
                  </span>
                </div>
                <p className="mt-2 text-sm font-bold text-white">{event.message}</p>
                <p className="mt-1 text-xs text-cyan-50/55">{new Date(event.timestamp).toLocaleTimeString()}</p>
                {event.data ? <pre className="mt-2 max-h-32 overflow-auto rounded bg-black/35 p-2 text-[11px] leading-5 text-cyan-50/80">{JSON.stringify(event.data, null, 2)}</pre> : null}
              </article>
            ))}
          </div>
        ) : (
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">{renderFields()}</dl>
        )}
      </div>
    </aside>
  );
}
