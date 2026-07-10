from __future__ import annotations

import math
from typing import Any

import httpx

from app.config import Settings


MOCK_PLACES = [
    {
        "id": "mock-cn-tower",
        "name": "CN Tower",
        "location": {"lat": 43.642566, "lon": -79.387057},
        "types": ["tourist_attraction", "landmark"],
        "address": "290 Bremner Blvd, Toronto, ON",
        "rating": 4.6,
        "openNow": True,
        "description": "Observation tower and Toronto landmark.",
        "googleMapsUrl": "https://www.google.com/maps/search/?api=1&query=CN%20Tower%20Toronto",
    },
    {
        "id": "mock-ripleys",
        "name": "Ripley's Aquarium of Canada",
        "location": {"lat": 43.642403, "lon": -79.386031},
        "types": ["aquarium", "tourist_attraction"],
        "address": "288 Bremner Blvd, Toronto, ON",
        "rating": 4.6,
        "openNow": True,
        "description": "Large aquarium next to the tower.",
        "googleMapsUrl": "https://www.google.com/maps/search/?api=1&query=Ripley%27s%20Aquarium%20Toronto",
    },
    {
        "id": "mock-union",
        "name": "Union Station",
        "location": {"lat": 43.645319, "lon": -79.380625},
        "types": ["transit_station", "landmark"],
        "address": "65 Front St W, Toronto, ON",
        "rating": 4.2,
        "openNow": True,
        "description": "Major railway and subway station.",
        "googleMapsUrl": "https://www.google.com/maps/search/?api=1&query=Union%20Station%20Toronto",
    },
    {
        "id": "mock-roy-thomson",
        "name": "Roy Thomson Hall",
        "location": {"lat": 43.646589, "lon": -79.386948},
        "types": ["performing_arts_theater", "point_of_interest"],
        "address": "60 Simcoe St, Toronto, ON",
        "rating": 4.6,
        "openNow": None,
        "description": "Concert hall and cultural venue.",
        "googleMapsUrl": "https://www.google.com/maps/search/?api=1&query=Roy%20Thomson%20Hall%20Toronto",
    },
]


def nearby_mock_places(lat: float, lon: float) -> list[dict[str, Any]]:
    if math.isclose(lat, 0) and math.isclose(lon, 0):
        return MOCK_PLACES
    return MOCK_PLACES


def _normalize_google_place(place: dict[str, Any]) -> dict[str, Any]:
    location = place.get("location") or {}
    display_name = place.get("displayName") or {}
    regular_hours = place.get("regularOpeningHours") or {}
    editorial = place.get("editorialSummary") or {}
    photos = place.get("photos") or []
    photo_name = photos[0].get("name") if photos and isinstance(photos[0], dict) else None

    return {
        "id": place.get("id") or place.get("name", "").replace("places/", ""),
        "name": display_name.get("text") or place.get("name") or "Unnamed place",
        "location": {"lat": location.get("latitude"), "lon": location.get("longitude")},
        "types": place.get("types") or [],
        "address": place.get("formattedAddress") or place.get("shortFormattedAddress"),
        "rating": place.get("rating"),
        "openNow": regular_hours.get("openNow"),
        "openingHours": regular_hours.get("weekdayDescriptions"),
        "description": editorial.get("text"),
        "googleMapsUrl": place.get("googleMapsUri"),
        "photoReference": photo_name,
    }


class PlacesProvider:
    def nearby(self, lat: float, lon: float, radius_meters: int) -> dict[str, Any]:
        raise NotImplementedError


class MockPlacesProvider(PlacesProvider):
    def nearby(self, lat: float, lon: float, radius_meters: int) -> dict[str, Any]:
        return {
            "source": "mock",
            "message": "Using mock places because no Google Places API key is configured.",
            "places": nearby_mock_places(lat, lon),
        }


class GooglePlacesProvider(PlacesProvider):
    def __init__(self, settings: Settings) -> None:
        self.settings = settings

    def nearby(self, lat: float, lon: float, radius_meters: int) -> dict[str, Any]:
        if not self.settings.google_places_api_key:
            return MockPlacesProvider().nearby(lat, lon, radius_meters)

        field_mask = ",".join(
            [
                "places.id",
                "places.displayName",
                "places.location",
                "places.types",
                "places.formattedAddress",
                "places.rating",
                "places.regularOpeningHours.openNow",
                "places.googleMapsUri",
                "places.editorialSummary",
                "places.photos.name",
            ]
        )
        payload = {
            "maxResultCount": 20,
            "locationRestriction": {
                "circle": {
                    "center": {"latitude": lat, "longitude": lon},
                    "radius": radius_meters,
                }
            },
        }
        headers = {
            "Content-Type": "application/json",
            "X-Goog-Api-Key": self.settings.google_places_api_key,
            "X-Goog-FieldMask": field_mask,
        }

        try:
            with httpx.Client(timeout=8) as client:
                response = client.post(self.settings.google_places_nearby_url, json=payload, headers=headers)
                response.raise_for_status()
                data = response.json()
        except Exception as exc:
            fallback = MockPlacesProvider().nearby(lat, lon, radius_meters)
            fallback["message"] = f"Google Places failed, using mock places: {exc}"
            return fallback

        return {
            "source": "google",
            "places": [_normalize_google_place(place) for place in data.get("places", [])],
        }


def get_places_provider(settings: Settings) -> PlacesProvider:
    if settings.google_places_api_key:
        return GooglePlacesProvider(settings)
    return MockPlacesProvider()
