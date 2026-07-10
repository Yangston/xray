"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Crosshair, MapPin, Navigation } from "lucide-react";
import { clamp, portraitPitchDegrees, projectEyeLevelPin, smoothHeading, smoothValue } from "@/lib/arProjection";
import { formatDistance } from "@/lib/geo";
import type { Coordinates, OrientationDiagnostics, RankedPlace } from "@/types";

type Props = {
  bestPlace?: RankedPlace;
  candidates?: RankedPlace[];
  heading?: number;
  loading?: boolean;
  location: Coordinates;
  lowConfidence: boolean;
  orientation: OrientationDiagnostics;
  onSelect: (place: RankedPlace) => void;
};

type ProjectedLabel = {
  candidate: RankedPlace;
  x: number;
  y: number;
  opacity: number;
  scale: number;
  relativeAngle: number;
};

const HORIZONTAL_FOV = 64;
const VERTICAL_FOV = 52;
const MAX_RENDER_ANGLE = 55;
const MAX_LABELS = 8;

function labelForTypes(types: string[]) {
  return types.slice(0, 2).map((type) => type.replaceAll("_", " ")).join(" / ") || "place";
}

function projectionOpacity(candidate: RankedPlace, relativeAngle: number) {
  const angleStrength = clamp(1 - Math.max(0, Math.abs(relativeAngle) - HORIZONTAL_FOV / 2) / (MAX_RENDER_ANGLE - HORIZONTAL_FOV / 2), 0.2, 1);
  const distanceStrength = clamp(1 - candidate.distanceMeters / 1700, 0.34, 1);
  const confidenceStrength = clamp(0.56 + candidate.confidence / 220, 0.56, 1);
  return clamp(angleStrength * distanceStrength * confidenceStrength, 0.22, 1);
}

function projectionScale(candidate: RankedPlace, isBest: boolean) {
  const distanceScale = clamp(1.12 - candidate.distanceMeters / 1500, 0.78, 1.08);
  return isBest ? clamp(distanceScale + 0.08, 0.88, 1.16) : distanceScale;
}

function orientationSource(orientation: OrientationDiagnostics): "browser" | "sensorlog" {
  return orientation.status.toLowerCase().includes("sensorlog") ? "sensorlog" : "browser";
}

export function PlaceLensOverlay({
  bestPlace,
  candidates = bestPlace ? [bestPlace] : [],
  heading = 0,
  loading = false,
  lowConfidence,
  orientation,
  onSelect
}: Props) {
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const candidatesRef = useRef<RankedPlace[]>([]);
  const targetPoseRef = useRef({
    heading,
    pitch: portraitPitchDegrees(orientation.beta, orientationSource(orientation)),
    source: orientationSource(orientation)
  });
  const poseRef = useRef({
    heading,
    pitch: portraitPitchDegrees(orientation.beta, orientationSource(orientation))
  });
  const [projectedLabels, setProjectedLabels] = useState<ProjectedLabel[]>([]);

  const visibleCandidates = useMemo(() => candidates.slice(0, MAX_LABELS), [candidates]);

  useEffect(() => {
    candidatesRef.current = visibleCandidates;
  }, [visibleCandidates]);

  useEffect(() => {
    const source = orientationSource(orientation);
    targetPoseRef.current = {
      heading,
      pitch: portraitPitchDegrees(orientation.beta, source),
      source
    };
  }, [heading, orientation]);

  useEffect(() => {
    let animationFrame = 0;
    let frame = 0;

    const animate = () => {
      animationFrame = window.requestAnimationFrame(animate);
      const overlay = overlayRef.current;
      if (!overlay) return;

      const bounds = overlay.getBoundingClientRect();
      if (bounds.width <= 0 || bounds.height <= 0) return;

      const pose = poseRef.current;
      const target = targetPoseRef.current;
      const headingSmoothing = target.source === "sensorlog" ? 0.08 : 0.22;
      const pitchSmoothing = target.source === "sensorlog" ? 0.07 : 0.2;
      pose.heading = smoothHeading(pose.heading, target.heading, headingSmoothing);
      pose.pitch = smoothValue(pose.pitch, target.pitch, pitchSmoothing);

      const labels = candidatesRef.current.flatMap((candidate) => {
        const projection = projectEyeLevelPin({
          heading: pose.heading,
          bearing: candidate.bearing,
          pitch: pose.pitch,
          width: bounds.width,
          height: bounds.height,
          horizontalFov: HORIZONTAL_FOV,
          verticalFov: VERTICAL_FOV,
          maxRenderAngle: MAX_RENDER_ANGLE
        });

        if (!projection.inFrame) return [];
        const isBest = candidate.place.id === bestPlace?.place.id;
        return [
          {
            candidate,
            x: projection.x,
            y: projection.y,
            opacity: projectionOpacity(candidate, projection.relativeAngle),
            scale: projectionScale(candidate, isBest),
            relativeAngle: projection.relativeAngle
          }
        ];
      });

      frame += 1;
      if (frame % 2 === 0) setProjectedLabels(labels);
    };

    animate();
    return () => window.cancelAnimationFrame(animationFrame);
  }, [bestPlace?.place.id]);

  return (
    <>
      <div ref={overlayRef} className="pointer-events-none absolute inset-0 z-20">
        <div className="absolute left-1/2 top-1/2 h-14 w-14 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/24" />
        <div className="absolute left-1/2 top-1/2 h-px w-24 -translate-x-1/2 bg-white/24" />
        <div className="absolute left-1/2 top-1/2 h-24 w-px -translate-y-1/2 bg-white/18" />
        <div className="absolute left-1/2 top-1/2 h-px w-full -translate-x-1/2 bg-cyan-100/10" />

        {projectedLabels.map(({ candidate, x, y, opacity, scale, relativeAngle }) => {
          const isBest = candidate.place.id === bestPlace?.place.id;
          return (
            <button
              key={candidate.place.id}
              type="button"
              onClick={() => onSelect(candidate)}
              className={`pointer-events-auto absolute flex -translate-x-1/2 -translate-y-1/2 items-center gap-2 text-left text-white shadow-glow backdrop-blur-md transition-transform active:scale-95 ${
                isBest ? "rounded-full border border-white/70 bg-black/42 px-2.5 py-2" : "rounded-full border border-white/28 bg-black/30 p-2"
              }`}
              style={{ left: x, top: y, opacity, transform: `translate(-50%, -50%) scale(${scale})` }}
              aria-label={`Select ${candidate.place.name}`}
            >
              <span className={`relative grid shrink-0 place-items-center rounded-full ${isBest ? "size-9 bg-white text-slate-950" : "size-7 bg-cyan-300 text-slate-950"}`}>
                <span className={`absolute rounded-full ${isBest ? "inset-[-7px] border border-scanner-lime/45" : "inset-[-5px] border border-cyan-200/24"}`} />
                <MapPin size={isBest ? 20 : 15} />
              </span>
              {isBest || candidate.confidence > 42 ? (
                <span className="max-w-[46vw] pr-1 md:max-w-[220px]">
                  <span className="block truncate text-xs font-black leading-tight">{candidate.place.name}</span>
                  <span className="block truncate text-[10px] font-bold text-white/72">
                    {formatDistance(candidate.distanceMeters)} / {Math.round(Math.abs(relativeAngle))} deg
                  </span>
                </span>
              ) : null}
            </button>
          );
        })}

        {!loading && projectedLabels.length === 0 ? (
          <div className="absolute left-1/2 top-1/2 w-[min(78vw,320px)] -translate-x-1/2 translate-y-14 rounded-full border border-white/18 bg-black/40 px-4 py-2 text-center text-xs font-bold text-white/82 backdrop-blur-md">
            Rotate slowly to find nearby points
          </div>
        ) : null}
      </div>

      <div className="pointer-events-none absolute inset-0 z-20 hidden items-center justify-center px-5 md:flex">
        <div className="absolute left-1/2 top-[17%] h-[44dvh] w-px bg-cyan-100/35" />
        <div className="absolute top-[17%] h-px w-24 bg-cyan-100/35" />
        <div className="absolute top-[calc(17%_-_10px)] grid size-5 place-items-center rounded-full border border-cyan-100/50 bg-slate-950/50">
          <Crosshair size={13} className="text-cyan-100" />
        </div>
        {bestPlace ? (
          <button
            type="button"
            onClick={() => onSelect(bestPlace)}
            className="pointer-events-auto mt-16 w-full max-w-sm rounded-lg border border-cyan-100/40 bg-slate-950/78 p-4 text-left text-white shadow-glow backdrop-blur-xl"
          >
            <div className="mb-3 flex items-center justify-between gap-3">
              <span className={`rounded-md px-2 py-1 text-xs font-black ${lowConfidence ? "bg-amber-300 text-slate-950" : "bg-cyan-300 text-slate-950"}`}>
                {bestPlace.confidence}% match
              </span>
              <span className="flex items-center gap-1 text-xs font-bold text-cyan-50/80">
                <Navigation size={13} /> {Math.round(bestPlace.angularDifference)} deg off
              </span>
            </div>
            <h2 className="text-xl font-black leading-tight tracking-normal">{bestPlace.place.name}</h2>
            <p className="mt-2 text-sm capitalize text-cyan-50/80">
              {labelForTypes(bestPlace.place.types)} / {formatDistance(bestPlace.distanceMeters)}
            </p>
            {lowConfidence ? <p className="mt-3 text-sm text-amber-100">Low confidence. Rotate slowly or pick from nearby candidates.</p> : null}
          </button>
        ) : (
          <div className="mt-20 rounded-lg border border-white/10 bg-black/60 px-4 py-3 text-center text-sm font-semibold text-cyan-50 backdrop-blur-md">
            No aligned place yet. Move outdoors, allow GPS, or rescan.
          </div>
        )}
      </div>
    </>
  );
}
