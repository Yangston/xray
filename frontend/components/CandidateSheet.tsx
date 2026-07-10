"use client";

import { ChevronUp, RefreshCw, Signal, Target, X } from "lucide-react";
import { formatDistance } from "@/lib/geo";
import type { RankedPlace } from "@/types";

type Props = {
  candidates: RankedPlace[];
  source: string;
  loading: boolean;
  message?: string;
  mobileOpen?: boolean;
  onRefresh: () => void;
  onSelect: (place: RankedPlace) => void;
  onMobileToggle?: () => void;
};

export function CandidateSheet({ candidates, source, loading, message, mobileOpen = false, onRefresh, onSelect, onMobileToggle }: Props) {
  return (
    <section className={`fixed inset-x-3 bottom-3 z-30 overflow-hidden rounded-lg border border-white/10 bg-slate-950/82 text-white shadow-glow backdrop-blur-xl md:inset-x-auto md:bottom-2 md:right-5 md:max-h-[44dvh] md:w-[450px] ${mobileOpen ? "max-h-[42dvh]" : "max-h-16"}`}>
      <div className="border-b border-white/10 px-3 py-3 md:border-b">
        <button type="button" onClick={onMobileToggle} className="mx-auto mb-2 grid h-5 w-14 place-items-center rounded-full text-cyan-50/70 md:hidden" aria-label={mobileOpen ? "Collapse nearby candidates" : "Open nearby candidates"}>
          {mobileOpen ? <X size={17} /> : <ChevronUp size={18} />}
        </button>
        <div className="flex items-center justify-between gap-3">
          <button type="button" onClick={onMobileToggle} className="min-w-0 text-left md:pointer-events-none" aria-label={mobileOpen ? "Collapse nearby candidates" : "Open nearby candidates"}>
            <p className="flex items-center gap-2 text-xs font-black uppercase tracking-[0.18em] text-scanner-lime">
              <Signal size={14} /> Nearby
            </p>
            <p className="mt-1 text-xs text-cyan-50/65">{source === "google" ? "Google Places" : "Mock mode"} / top {Math.min(candidates.length, 8)}</p>
          </button>
          <button type="button" onClick={onRefresh} className="grid size-10 shrink-0 place-items-center rounded-md border border-cyan-100/25 bg-white/10 text-cyan-50" aria-label="Rescan nearby places" title="Rescan nearby places">
            <RefreshCw size={18} />
          </button>
        </div>
        {message && (mobileOpen || !candidates.length) ? <p className="mt-2 text-xs text-amber-100">{message}</p> : null}
      </div>

      <div className={`${mobileOpen ? "block" : "hidden"} max-h-[29dvh] overflow-y-auto px-2 py-2 md:block`}>
        {loading ? <div className="rounded-md bg-white/[0.08] p-4 text-sm text-cyan-50/80">Looking up nearby places...</div> : null}
        {!loading && candidates.length === 0 ? <div className="rounded-md bg-white/[0.08] p-4 text-sm text-cyan-50/80">No places nearby. Try a larger movement or refresh.</div> : null}
        <div className="space-y-2">
          {candidates.slice(0, 8).map((candidate) => (
            <button
              key={candidate.place.id}
              type="button"
              onClick={() => onSelect(candidate)}
              className="w-full rounded-md border border-white/10 bg-white/[0.055] p-3 text-left transition hover:border-cyan-100/35 hover:bg-white/[0.09]"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-black">{candidate.place.name}</h3>
                  <p className="mt-1 truncate text-xs capitalize text-cyan-50/65">
                    {candidate.place.types[0]?.replaceAll("_", " ") ?? "place"} / {formatDistance(candidate.distanceMeters)}
                  </p>
                  <p className="mt-1 flex items-center gap-1 text-[11px] font-bold text-cyan-100/70">
                    <Target size={12} /> {Math.round(candidate.bearing)} deg bearing / {Math.round(candidate.angularDifference)} deg off
                  </p>
                </div>
                <span className="shrink-0 rounded-md bg-cyan-300 px-2 py-1 text-xs font-black text-slate-950">{candidate.confidence}%</span>
              </div>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
