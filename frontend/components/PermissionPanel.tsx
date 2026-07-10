"use client";

import { Camera, Compass, MapPin, Play, Radar, RadioTower } from "lucide-react";

type Props = {
  onStart: () => void;
  status: string;
  sensorLogEnabled: boolean;
  onToggleSensorLog: () => void;
};

export function PermissionPanel({ onStart, status, sensorLogEnabled, onToggleSensorLog }: Props) {
  return (
    <section className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-scanner-ink px-5 py-10 text-white">
      <div className="absolute inset-0 scanner-grid opacity-35" />
      <div className="absolute inset-x-0 top-10 mx-auto h-56 w-56 rounded-full border border-cyan-300/20 shadow-cone" />
      <div className="relative z-10 w-full max-w-md rounded-lg border border-white/10 bg-slate-950/78 p-5 shadow-glow backdrop-blur-xl">
        <p className="mb-3 flex items-center gap-2 text-xs font-black uppercase tracking-[0.22em] text-scanner-lime">
          <Radar size={15} /> Field console
        </p>
        <h1 className="text-5xl font-black leading-none tracking-normal text-white sm:text-6xl">Place Lens</h1>
        <p className="mt-5 text-base leading-7 text-cyan-50/78">Start the camera, GPS, compass, and motion diagnostics for live place targeting.</p>
        <div className="mt-5 grid grid-cols-3 gap-2">
          <div className="rounded-md border border-white/10 bg-white/[0.06] p-3">
            <Camera size={18} className="text-cyan-200" />
            <p className="mt-2 text-xs font-black">Camera</p>
          </div>
          <div className="rounded-md border border-white/10 bg-white/[0.06] p-3">
            <MapPin size={18} className="text-cyan-200" />
            <p className="mt-2 text-xs font-black">GPS</p>
          </div>
          <div className="rounded-md border border-white/10 bg-white/[0.06] p-3">
            <Compass size={18} className="text-cyan-200" />
            <p className="mt-2 text-xs font-black">Compass</p>
          </div>
        </div>
        <button
          type="button"
          onClick={onStart}
          className="mt-6 flex w-full items-center justify-center gap-2 rounded-md border border-cyan-200/60 bg-cyan-300 px-5 py-4 text-base font-black text-slate-950 shadow-glow transition hover:bg-cyan-100"
        >
          <Play size={18} fill="currentColor" /> Start scan
        </button>
        <button
          type="button"
          onClick={onToggleSensorLog}
          className={`mt-3 flex w-full items-center justify-center gap-2 rounded-md border px-4 py-3 text-sm font-black transition ${sensorLogEnabled ? "border-lime-200/60 bg-lime-300 text-slate-950" : "border-white/10 bg-white/10 text-cyan-50"}`}
        >
          <RadioTower size={17} /> SensorLog mode
        </button>
        {status ? <p className="mt-4 min-h-6 text-sm text-cyan-100/75">{status}</p> : null}
      </div>
    </section>
  );
}
