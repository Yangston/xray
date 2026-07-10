export type Coordinates = {
  lat: number;
  lon: number;
};

export type DebugEventLevel = "info" | "warn" | "error";

export type DebugEvent = {
  id: string;
  timestamp: number;
  source: string;
  level: DebugEventLevel;
  message: string;
  data?: Record<string, unknown>;
};

export type GeoDiagnostics = {
  lat: number;
  lon: number;
  accuracy: number | null;
  altitude: number | null;
  altitudeAccuracy: number | null;
  speed: number | null;
  heading: number | null;
  timestamp: number | null;
  status: string;
  source: "gps" | "fallback" | "sensorlog";
};

export type OrientationDiagnostics = {
  heading: number;
  alpha: number | null;
  beta: number | null;
  gamma: number | null;
  absolute: boolean | null;
  webkitCompassHeading: number | null;
  manual: boolean;
  calibrationOffset: number;
  timestamp: number | null;
  status: string;
};

export type MotionDiagnostics = {
  acceleration: { x: number | null; y: number | null; z: number | null };
  accelerationIncludingGravity: { x: number | null; y: number | null; z: number | null };
  rotationRate: { alpha: number | null; beta: number | null; gamma: number | null };
  interval: number | null;
  timestamp: number | null;
  status: string;
  supported: boolean;
};

export type SensorLogSample = {
  source: { ip: string; port: number };
  receivedAt: number;
  sample: number | null;
  deviceId: string | null;
  location: {
    lat: number;
    lon: number;
    altitude: number | null;
    accuracy: number | null;
    altitudeAccuracy: number | null;
    speed: number | null;
    course: number | null;
    timestamp: number | null;
  };
  orientation: {
    heading: number | null;
    trueHeading: number | null;
    magneticHeading: number | null;
    headingAccuracy: number | null;
    roll: number | null;
    pitch: number | null;
    yaw: number | null;
    quaternion: { x: number | null; y: number | null; z: number | null; w: number | null };
    timestamp: number | null;
  };
  motion: {
    acceleration: { x: number | null; y: number | null; z: number | null };
    accelerationIncludingGravity: { x: number | null; y: number | null; z: number | null };
    gravity: { x: number | null; y: number | null; z: number | null };
    rotationRate: { alpha: number | null; beta: number | null; gamma: number | null };
    timestamp: number | null;
  };
  battery: {
    state: number | null;
    level: number | null;
    timestamp: number | null;
  };
};

export type SensorLogStatus = {
  enabled: boolean;
  udpHost: string;
  udpPort: number;
  sampleCount: number;
  packetCount: number;
  byteCount: number;
  parseErrorCount: number;
  droppedCount: number;
  subscriberCount: number;
  lastPacketAt: number | null;
  lastPacketSource: { ip: string; port: number } | null;
  bufferedBytes: number;
  latestReceivedAt: number | null;
  latestSource: { ip: string; port: number } | null;
  error?: string | null;
};

export type CameraDiagnostics = {
  state: "idle" | "loading" | "live" | "denied" | "unavailable" | "insecure";
  label: string | null;
  readyState: number | null;
  paused: boolean | null;
  muted: boolean | null;
  dimensions: { width: number | null; height: number | null };
  settings: {
    facingMode?: string;
    width?: number;
    height?: number;
    frameRate?: number;
    aspectRatio?: number;
  };
  timestamp: number | null;
  status: string;
};

export type RuntimeDiagnostics = {
  secureContext: boolean;
  userAgent: string;
  viewport: { width: number; height: number };
  devicePixelRatio: number;
  online: boolean;
  connection: {
    effectiveType?: string;
    downlink?: number;
    rtt?: number;
    saveData?: boolean;
  };
  apiBaseUrl: string;
  timestamp: number;
};

export type PlacesDiagnostics = {
  source: PlacesSource;
  loading: boolean;
  count: number;
  radiusMeters: number;
  lastRequestDurationMs: number | null;
  status: string;
  message?: string;
  error?: string;
  bestCandidate?: {
    name: string;
    confidence: number;
    bearing: number;
    distanceMeters: number;
    angularDifference: number;
  };
  timestamp: number | null;
};

export type PlaceLocation = Coordinates;

export type Place = {
  id: string;
  name: string;
  location: PlaceLocation;
  types: string[];
  address?: string;
  rating?: number;
  openNow?: boolean | null;
  openingHours?: string[];
  description?: string;
  googleMapsUrl?: string;
  photoReference?: string;
};

export type RankedPlace = {
  place: Place;
  distanceMeters: number;
  bearing: number;
  angularDifference: number;
  confidence: number;
};

export type PlacesSource = "google" | "mock";
