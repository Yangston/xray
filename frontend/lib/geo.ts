import type { Coordinates, Place, RankedPlace } from "@/types";

const earthRadiusMeters = 6371008.8;

function toRadians(degrees: number) {
  return (degrees * Math.PI) / 180;
}

function toDegrees(radians: number) {
  return (radians * 180) / Math.PI;
}

export function normalizeHeading(heading: number) {
  return ((heading % 360) + 360) % 360;
}

export function angleDifference(a: number, b: number) {
  const diff = Math.abs(normalizeHeading(a) - normalizeHeading(b));
  return Math.min(diff, 360 - diff);
}

export function distanceMeters(from: Coordinates, to: Coordinates) {
  const lat1 = toRadians(from.lat);
  const lat2 = toRadians(to.lat);
  const deltaLat = toRadians(to.lat - from.lat);
  const deltaLon = toRadians(to.lon - from.lon);
  const a = Math.sin(deltaLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLon / 2) ** 2;
  return earthRadiusMeters * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function bearingDegrees(from: Coordinates, to: Coordinates) {
  const lat1 = toRadians(from.lat);
  const lat2 = toRadians(to.lat);
  const deltaLon = toRadians(to.lon - from.lon);
  const y = Math.sin(deltaLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(deltaLon);
  return normalizeHeading(toDegrees(Math.atan2(y, x)));
}

export function confidenceScore(distanceValue: number, angularDifferenceValue: number, rating?: number) {
  const angleScore = Math.max(0, 1 - angularDifferenceValue / 55);
  const distanceScore = Math.max(0, 1 - distanceValue / 900);
  const ratingBoost = rating ? Math.min(0.08, Math.max(0, rating - 3.5) * 0.035) : 0;
  return Math.round(Math.min(1, angleScore * 0.68 + distanceScore * 0.28 + ratingBoost) * 100);
}

export function rankPlaces(places: Place[], origin: Coordinates, heading: number, maxDistanceMeters = 1200): RankedPlace[] {
  return places
    .flatMap((place) => {
      const distanceValue = distanceMeters(origin, place.location);
      if (distanceValue > maxDistanceMeters) return [];
      const placeBearing = bearingDegrees(origin, place.location);
      const angularDifferenceValue = angleDifference(heading, placeBearing);
      const confidence = confidenceScore(distanceValue, angularDifferenceValue, place.rating);
      return [
        {
          place,
          distanceMeters: distanceValue,
          bearing: placeBearing,
          angularDifference: angularDifferenceValue,
          confidence
        }
      ];
    })
    .sort((a, b) => b.confidence - a.confidence || a.angularDifference - b.angularDifference || a.distanceMeters - b.distanceMeters);
}

export function formatDistance(meters: number) {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}
