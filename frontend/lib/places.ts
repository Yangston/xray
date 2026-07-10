import { getApiBaseUrl } from "@/lib/apiBase";
import type { Place, PlacesSource } from "@/types";

export type PlacesResult = {
  source: PlacesSource;
  message?: string;
  places: Place[];
};

export interface PlacesProvider {
  nearby(lat: number, lon: number, radiusMeters?: number): Promise<PlacesResult>;
}

const mockPlaces: Place[] = [
  {
    id: "mock-cn-tower",
    name: "CN Tower",
    location: { lat: 43.642566, lon: -79.387057 },
    types: ["landmark", "tourist_attraction"],
    address: "290 Bremner Blvd, Toronto, ON",
    rating: 4.6,
    openNow: true,
    description: "Observation tower and Toronto landmark.",
    googleMapsUrl: "https://www.google.com/maps/search/?api=1&query=CN%20Tower%20Toronto"
  },
  {
    id: "mock-ripleys",
    name: "Ripley's Aquarium of Canada",
    location: { lat: 43.642403, lon: -79.386031 },
    types: ["aquarium", "tourist_attraction"],
    address: "288 Bremner Blvd, Toronto, ON",
    rating: 4.6,
    openNow: true,
    description: "Large aquarium next to the tower.",
    googleMapsUrl: "https://www.google.com/maps/search/?api=1&query=Ripley%27s%20Aquarium%20Toronto"
  },
  {
    id: "mock-union",
    name: "Union Station",
    location: { lat: 43.645319, lon: -79.380625 },
    types: ["transit_station", "landmark"],
    address: "65 Front St W, Toronto, ON",
    rating: 4.2,
    openNow: true,
    description: "Major railway and subway station.",
    googleMapsUrl: "https://www.google.com/maps/search/?api=1&query=Union%20Station%20Toronto"
  }
];

function normalizePlace(place: Place): Place {
  return {
    ...place,
    types: place.types ?? [],
    location: {
      lat: Number(place.location.lat),
      lon: Number(place.location.lon)
    }
  };
}

export class MockPlacesProvider implements PlacesProvider {
  async nearby(lat?: number, lon?: number, radiusMeters?: number): Promise<PlacesResult> {
    void lat;
    void lon;
    void radiusMeters;
    return {
      source: "mock",
      message: "Using bundled mock places for local testing.",
      places: mockPlaces
    };
  }
}

export class GooglePlacesProvider implements PlacesProvider {
  async nearby(lat: number, lon: number, radiusMeters = 750): Promise<PlacesResult> {
    const response = await fetch(
      `${getApiBaseUrl()}/api/places/nearby?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&radius=${encodeURIComponent(radiusMeters)}`,
      { cache: "no-store" }
    );
    if (!response.ok) throw new Error(`Places request failed with ${response.status}`);
    const payload = (await response.json()) as PlacesResult;
    return {
      ...payload,
      places: payload.places.filter((place) => place.location).map(normalizePlace)
    };
  }
}

export async function fetchNearbyPlaces(lat: number, lon: number, radiusMeters = 750): Promise<PlacesResult> {
  try {
    return await new GooglePlacesProvider().nearby(lat, lon, radiusMeters);
  } catch {
    return new MockPlacesProvider().nearby(lat, lon, radiusMeters);
  }
}
