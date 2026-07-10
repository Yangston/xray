"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bug, Compass, Crosshair, Gauge, LocateFixed, RadioTower, RefreshCw, RotateCcw, Satellite, Video } from "lucide-react";
import { CameraFeed } from "@/components/CameraFeed";
import { CandidateSheet } from "@/components/CandidateSheet";
import { DiagnosticsDrawer } from "@/components/DiagnosticsDrawer";
import { PermissionPanel } from "@/components/PermissionPanel";
import { PlaceLensOverlay } from "@/components/PlaceLensOverlay";
import { useDebugEvents } from "@/hooks/useDebugEvents";
import { useDeviceHeading } from "@/hooks/useDeviceHeading";
import { useDeviceLocation } from "@/hooks/useDeviceLocation";
import { initialMotionDiagnostics, useDeviceMotion } from "@/hooks/useDeviceMotion";
import { useRuntimeDiagnostics } from "@/hooks/useRuntimeDiagnostics";
import { useSensorLog } from "@/hooks/useSensorLog";
import { formatDistance, rankPlaces } from "@/lib/geo";
import { fetchNearbyPlaces } from "@/lib/places";
import type { CameraDiagnostics, Place, PlacesDiagnostics, PlacesSource, RankedPlace } from "@/types";

function typeLabel(types: string[]) {
  return types.slice(0, 3).map((type) => type.replaceAll("_", " ")).join(" / ") || "place";
}

const initialCameraDiagnostics: CameraDiagnostics = {
  state: "idle",
  label: null,
  readyState: null,
  paused: null,
  muted: null,
  dimensions: { width: null, height: null },
  settings: {},
  timestamp: null,
  status: "Camera idle."
};

function StatusPill({ icon: Icon, label, value, tone = "cyan" }: { icon: typeof Video; label: string; value: string; tone?: "cyan" | "lime" | "amber" | "rose" }) {
  const toneClass = {
    cyan: "border-cyan-100/20 text-cyan-50",
    lime: "border-lime-200/25 text-lime-100",
    amber: "border-amber-200/25 text-amber-100",
    rose: "border-rose-200/25 text-rose-100"
  }[tone];
  return (
    <div className={`min-w-0 rounded-md border bg-slate-950/72 px-2.5 py-2 backdrop-blur-md ${toneClass}`}>
      <p className="flex items-center gap-1.5 text-[10px] font-black uppercase tracking-normal opacity-70">
        <Icon size={12} /> {label}
      </p>
      <p className="mt-1 truncate text-xs font-black">{value}</p>
    </div>
  );
}

function IconButton({ label, onClick, children, active = false }: { label: string; onClick: () => void; children: React.ReactNode; active?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`grid size-11 place-items-center rounded-md border backdrop-blur-md transition ${active ? "border-cyan-100/45 bg-cyan-300 text-slate-950" : "border-white/10 bg-slate-950/72 text-cyan-50 hover:border-cyan-100/35"}`}
      aria-label={label}
      title={label}
    >
      {children}
    </button>
  );
}

export default function Home() {
  const [started, setStarted] = useState(false);
  const [cameraDiagnostics, setCameraDiagnostics] = useState<CameraDiagnostics>(initialCameraDiagnostics);
  const [places, setPlaces] = useState<Place[]>([]);
  const [placesSource, setPlacesSource] = useState<PlacesSource>("mock");
  const [placesStatus, setPlacesStatus] = useState("Places idle.");
  const [placesMessage, setPlacesMessage] = useState<string | undefined>();
  const [placesError, setPlacesError] = useState<string | undefined>();
  const [placesDuration, setPlacesDuration] = useState<number | null>(null);
  const [placesLoading, setPlacesLoading] = useState(false);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [mobileCandidatesOpen, setMobileCandidatesOpen] = useState(false);
  const [selectedPlace, setSelectedPlace] = useState<RankedPlace | null>(null);
  const [sensorLogEnabled, setSensorLogEnabled] = useState(false);
  const { events, addEvent, clearEvents } = useDebugEvents();
  const lastRankingLogRef = useRef<{ id: string | null; timestamp: number }>({ id: null, timestamp: 0 });
  const {
    location: nativeLocation,
    accuracy: nativeAccuracy,
    status: nativeLocationStatus,
    diagnostics: nativeLocationDiagnostics,
    requestLocation
  } = useDeviceLocation(started && !sensorLogEnabled, addEvent);
  const {
    heading: nativeHeading,
    status: nativeHeadingStatus,
    manual: nativeManual,
    diagnostics: nativeOrientationDiagnostics,
    requestHeading,
    setManualHeading,
    resetHeading
  } = useDeviceHeading(started && !sensorLogEnabled, addEvent);
  const nativeMotionDiagnostics = useDeviceMotion(started && !sensorLogEnabled, addEvent);
  const sensorLog = useSensorLog(sensorLogEnabled, addEvent);
  const runtimeDiagnostics = useRuntimeDiagnostics();
  const handleCameraStatus = useCallback(() => undefined, []);
  const location = sensorLogEnabled && sensorLog.location ? sensorLog.location : nativeLocation;
  const accuracy = sensorLogEnabled ? sensorLog.accuracy : nativeAccuracy;
  const locationStatus = sensorLogEnabled ? sensorLog.connectionStatus : nativeLocationStatus;
  const locationDiagnostics = sensorLogEnabled && sensorLog.locationDiagnostics ? sensorLog.locationDiagnostics : nativeLocationDiagnostics;
  const heading = sensorLogEnabled && sensorLog.heading !== null ? sensorLog.heading : nativeHeading;
  const headingStatus = sensorLogEnabled ? sensorLog.connectionStatus : nativeHeadingStatus;
  const manual = sensorLogEnabled ? false : nativeManual;
  const orientationDiagnostics = sensorLogEnabled && sensorLog.orientationDiagnostics ? sensorLog.orientationDiagnostics : nativeOrientationDiagnostics;
  const motionDiagnostics = sensorLogEnabled && sensorLog.motionDiagnostics ? sensorLog.motionDiagnostics : nativeMotionDiagnostics;

  const candidates = useMemo(() => rankPlaces(places, location, heading), [heading, location, places]);
  const bestPlace = candidates[0];
  const lowConfidence = !bestPlace || bestPlace.confidence < 58 || bestPlace.angularDifference > 32;
  const placesRadiusMeters = 850;
  const confidenceTone = !bestPlace ? "rose" : lowConfidence ? "amber" : "lime";
  const placesDiagnostics: PlacesDiagnostics = useMemo(
    () => ({
      source: placesSource,
      loading: placesLoading,
      count: places.length,
      radiusMeters: placesRadiusMeters,
      lastRequestDurationMs: placesDuration,
      status: placesStatus,
      message: placesMessage,
      error: placesError,
      bestCandidate: bestPlace
        ? {
            name: bestPlace.place.name,
            confidence: bestPlace.confidence,
            bearing: bestPlace.bearing,
            distanceMeters: bestPlace.distanceMeters,
            angularDifference: bestPlace.angularDifference
          }
        : undefined,
      timestamp: Date.now()
    }),
    [bestPlace, places.length, placesDuration, placesError, placesLoading, placesMessage, placesSource, placesStatus]
  );

  useEffect(() => {
    if (!started || !bestPlace) return;
    const now = Date.now();
    if (lastRankingLogRef.current.id === bestPlace.place.id && now - lastRankingLogRef.current.timestamp < 5000) return;
    lastRankingLogRef.current = { id: bestPlace.place.id, timestamp: now };
    addEvent("ranking", "Best candidate updated.", "info", {
      name: bestPlace.place.name,
      confidence: bestPlace.confidence,
      bearing: Math.round(bestPlace.bearing),
      distanceMeters: Math.round(bestPlace.distanceMeters)
    });
  }, [addEvent, bestPlace, started]);

  const loadPlaces = useCallback(
    async (lat = location.lat, lon = location.lon) => {
      setPlacesLoading(true);
      setPlacesStatus("Loading nearby places...");
      setPlacesError(undefined);
      const startedAt = performance.now();
      addEvent("places", "Nearby places fetch started.", "info", { lat, lon, radiusMeters: placesRadiusMeters });
      try {
        const result = await fetchNearbyPlaces(lat, lon, placesRadiusMeters);
        const duration = Math.round(performance.now() - startedAt);
        setPlaces(result.places);
        setPlacesSource(result.source);
        setPlacesMessage(result.message);
        setPlacesDuration(duration);
        setPlacesStatus(result.places.length ? `${result.places.length} places loaded.` : "No nearby places returned.");
        addEvent("places", "Nearby places fetch succeeded.", "info", { count: result.places.length, source: result.source, durationMs: duration });
      } catch (error) {
        const message = error instanceof Error ? error.message : "Places lookup failed.";
        setPlacesStatus(message);
        setPlacesError(message);
        setPlacesDuration(Math.round(performance.now() - startedAt));
        addEvent("places", "Nearby places fetch failed.", "error", { message });
      } finally {
        setPlacesLoading(false);
      }
    },
    [addEvent, location.lat, location.lon]
  );

  const start = useCallback(async () => {
    setStarted(true);
    addEvent("app", "Scanner start requested.");
    if (sensorLogEnabled) {
      await loadPlaces(location.lat, location.lon);
      return;
    }
    const headingPromise = requestHeading();
    const coords = await requestLocation();
    await Promise.all([headingPromise, loadPlaces(coords.lat, coords.lon)]);
  }, [addEvent, loadPlaces, location.lat, location.lon, requestHeading, requestLocation, sensorLogEnabled]);

  useEffect(() => {
    if (!started) return;
    const timer = window.setTimeout(() => {
      void loadPlaces();
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [location.lat, location.lon, loadPlaces, started]);

  if (!started) {
    return <PermissionPanel onStart={start} status={[locationStatus, headingStatus, placesStatus].join(" ")} sensorLogEnabled={sensorLogEnabled} onToggleSensorLog={() => setSensorLogEnabled((enabled) => !enabled)} />;
  }

  return (
    <main className="relative min-h-dvh overflow-hidden bg-scanner-ink text-white">
      <CameraFeed active={started} onStatus={handleCameraStatus} onDiagnostics={setCameraDiagnostics} addEvent={addEvent} />
      <div className="pointer-events-none absolute inset-0 z-10 bg-gradient-to-b from-black/72 via-black/18 to-black/86" />
      <div className="pointer-events-none absolute inset-0 z-10 hidden opacity-16 scanner-grid md:block" />

      <section className="absolute left-3 right-3 top-3 z-30 md:hidden">
        <div className="mx-auto flex max-w-sm items-center justify-between gap-2 rounded-full border border-white/12 bg-black/34 px-2.5 py-2 text-white shadow-glow backdrop-blur-md">
          <span className={`grid size-7 place-items-center rounded-full ${cameraDiagnostics.state === "live" ? "bg-white text-slate-950" : "bg-amber-300 text-slate-950"}`}>
            <Video size={14} />
          </span>
          <span className={`grid size-7 place-items-center rounded-full ${locationDiagnostics.source === "fallback" ? "bg-amber-300 text-slate-950" : "bg-white text-slate-950"}`}>
            <LocateFixed size={14} />
          </span>
          <span className={`grid size-7 place-items-center rounded-full ${manual ? "bg-amber-300 text-slate-950" : "bg-white text-slate-950"}`}>
            <Compass size={14} />
          </span>
          <span className="min-w-0 flex-1 truncate px-1 text-center text-xs font-black">
            {bestPlace ? bestPlace.place.name : placesLoading ? "Scanning nearby" : "Point camera at places"}
          </span>
          <span className="rounded-full bg-white/14 px-2 py-1 text-[11px] font-black text-white">{bestPlace ? `${bestPlace.confidence}%` : places.length}</span>
        </div>
      </section>

      <section className="absolute inset-x-2 top-2 z-30 hidden md:block md:left-5 md:right-5">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          <StatusPill icon={Video} label="Camera" value={cameraDiagnostics.state} tone={cameraDiagnostics.state === "live" ? "lime" : "amber"} />
          <StatusPill icon={LocateFixed} label={sensorLogEnabled ? "SensorLog GPS" : "GPS"} value={accuracy ? `${Math.round(accuracy)} m` : locationDiagnostics.source} tone={locationDiagnostics.source === "fallback" ? "amber" : "lime"} />
          <StatusPill icon={Compass} label="Heading" value={`${Math.round(heading)} deg${manual ? " manual" : ""}`} tone={manual ? "amber" : "lime"} />
          <StatusPill icon={Gauge} label="Confidence" value={bestPlace ? `${bestPlace.confidence}%` : "none"} tone={confidenceTone} />
          <StatusPill icon={Satellite} label="Places" value={placesLoading ? "loading" : `${places.length} ${placesSource}`} tone={places.length ? "cyan" : "amber"} />
          <StatusPill icon={Crosshair} label="Target" value={bestPlace ? `${Math.round(bestPlace.angularDifference)} deg off` : "unlocked"} tone={lowConfidence ? "amber" : "lime"} />
        </div>
      </section>

      <div className="absolute right-3 top-20 z-30 flex flex-col gap-2 md:hidden">
        <IconButton label="Refresh nearby places" onClick={() => void loadPlaces()}>
          <RefreshCw size={19} />
        </IconButton>
        <IconButton label="Calibrate heading" onClick={resetHeading}>
          <Compass size={19} />
        </IconButton>
        <IconButton label="Open diagnostics" onClick={() => setDiagnosticsOpen(true)} active={diagnosticsOpen}>
          <Bug size={19} />
        </IconButton>
      </div>

      <div className="absolute right-2 top-36 z-30 hidden flex-col gap-2 md:right-5 md:top-32 md:flex">
        <IconButton label={sensorLogEnabled ? "Disable SensorLog mode" : "Enable SensorLog mode"} onClick={() => setSensorLogEnabled((enabled) => !enabled)} active={sensorLogEnabled}>
          <RadioTower size={19} />
        </IconButton>
        <IconButton label="Calibrate heading" onClick={resetHeading}>
          <Compass size={19} />
        </IconButton>
        <IconButton label="Refresh nearby places" onClick={() => void loadPlaces()}>
          <RefreshCw size={19} />
        </IconButton>
        <IconButton label="Reset heading to forward" onClick={() => setManualHeading(heading)}>
          <RotateCcw size={19} />
        </IconButton>
        <IconButton label="Open diagnostics" onClick={() => setDiagnosticsOpen(true)} active={diagnosticsOpen}>
          <Bug size={19} />
        </IconButton>
      </div>

      {manual ? (
        <section className="absolute inset-x-3 bottom-24 z-30 rounded-lg border border-white/10 bg-slate-950/78 p-3 backdrop-blur-xl md:bottom-auto md:left-5 md:right-auto md:top-36 md:w-[390px]">
          <div className="flex items-center justify-between gap-2">
            <button type="button" onClick={() => setManualHeading(heading - 10)} className="grid size-10 place-items-center rounded-md bg-white/10 text-sm font-black" aria-label="Rotate heading left">
              -10
            </button>
            <p className="text-xs font-black uppercase tracking-[0.18em] text-cyan-50/75">Manual compass / {Math.round(heading)} deg</p>
            <button type="button" onClick={() => setManualHeading(heading + 10)} className="grid size-10 place-items-center rounded-md bg-white/10 text-sm font-black" aria-label="Rotate heading right">
              +10
            </button>
          </div>
          <input
            type="range"
            min="0"
            max="360"
            value={Math.round(heading)}
            onChange={(event) => setManualHeading(Number(event.target.value))}
            className="mt-3 w-full accent-cyan-300"
            aria-label="Manual heading"
          />
        </section>
      ) : null}

      <PlaceLensOverlay
        candidates={candidates}
        bestPlace={bestPlace}
        heading={heading}
        loading={placesLoading}
        location={location}
        lowConfidence={lowConfidence}
        orientation={orientationDiagnostics}
        onSelect={setSelectedPlace}
      />

      {selectedPlace ? (
        <section className="fixed inset-x-3 bottom-20 z-40 max-h-[44dvh] overflow-y-auto rounded-lg border border-cyan-100/25 bg-slate-950/90 p-4 text-white shadow-glow backdrop-blur-xl md:inset-x-2 md:bottom-[46dvh] md:left-5 md:right-auto md:w-[390px]">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-scanner-lime">{typeLabel(selectedPlace.place.types)}</p>
              <h2 className="mt-1 text-xl font-black">{selectedPlace.place.name}</h2>
            </div>
            <button type="button" onClick={() => setSelectedPlace(null)} className="rounded-md bg-white/10 px-3 py-2 text-sm font-black">
              Close
            </button>
          </div>
          <p className="mt-2 text-sm text-cyan-50/80">
            {formatDistance(selectedPlace.distanceMeters)} away / {selectedPlace.confidence}% confidence
          </p>
          {selectedPlace.place.rating ? <p className="mt-2 text-sm">Rating: {selectedPlace.place.rating.toFixed(1)}</p> : null}
          {selectedPlace.place.openNow !== undefined && selectedPlace.place.openNow !== null ? <p className="mt-1 text-sm">{selectedPlace.place.openNow ? "Open now" : "Closed now"}</p> : null}
          {selectedPlace.place.address ? <p className="mt-2 text-sm text-cyan-50/80">{selectedPlace.place.address}</p> : null}
          {selectedPlace.place.description ? <p className="mt-2 text-sm text-cyan-50/80">{selectedPlace.place.description}</p> : null}
          {selectedPlace.place.googleMapsUrl ? (
            <a href={selectedPlace.place.googleMapsUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex rounded-md bg-cyan-300 px-3 py-2 text-sm font-black text-slate-950">
              Open in Maps
            </a>
          ) : null}
        </section>
      ) : null}

      <CandidateSheet
        candidates={candidates}
        source={placesSource}
        loading={placesLoading}
        message={lowConfidence ? placesMessage ?? "Low confidence: choose from the candidate list." : placesMessage}
        mobileOpen={mobileCandidatesOpen}
        onRefresh={() => void loadPlaces()}
        onSelect={setSelectedPlace}
        onMobileToggle={() => setMobileCandidatesOpen((open) => !open)}
      />

      <DiagnosticsDrawer
        open={diagnosticsOpen}
        onClose={() => setDiagnosticsOpen(false)}
        snapshot={{
          location: locationDiagnostics,
          orientation: orientationDiagnostics,
          motion: motionDiagnostics ?? initialMotionDiagnostics,
          camera: cameraDiagnostics,
          runtime: runtimeDiagnostics,
          places: placesDiagnostics,
          events
        }}
        onClearEvents={clearEvents}
      />
    </main>
  );
}
