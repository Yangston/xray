export function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function shortestAngleDelta(from: number, to: number) {
  const delta = ((to - from + 540) % 360) - 180;
  return delta;
}

export function smoothHeading(current: number, target: number, amount: number) {
  return ((current + shortestAngleDelta(current, target) * amount) % 360 + 360) % 360;
}

export function smoothValue(current: number, target: number, amount: number) {
  return current + (target - current) * amount;
}

export function deadband(value: number, threshold: number) {
  return Math.abs(value) < threshold ? 0 : value;
}

export function portraitPitchDegrees(beta: number | null, source: "browser" | "sensorlog" = "browser") {
  if (beta === null || !Number.isFinite(beta)) return 0;
  if (source === "sensorlog") return clamp(deadband(beta, 0.7), -45, 45);
  if (Math.abs(beta) > 45) return clamp(beta - 90, -65, 65);
  return clamp(beta, -55, 55);
}

export type EyeLevelProjection = {
  x: number;
  y: number;
  relativeAngle: number;
  inFrame: boolean;
};

export function projectEyeLevelPin({
  heading,
  bearing,
  pitch,
  width,
  height,
  horizontalFov,
  verticalFov,
  maxRenderAngle
}: {
  heading: number;
  bearing: number;
  pitch: number;
  width: number;
  height: number;
  horizontalFov: number;
  verticalFov: number;
  maxRenderAngle: number;
}): EyeLevelProjection {
  const relativeAngle = shortestAngleDelta(heading, bearing);
  const x = width * (0.5 + relativeAngle / horizontalFov);
  const y = height * (0.5 + pitch / verticalFov);

  return {
    x,
    y,
    relativeAngle,
    inFrame: Math.abs(relativeAngle) <= maxRenderAngle && x > -140 && x < width + 140 && y > -110 && y < height + 110
  };
}
