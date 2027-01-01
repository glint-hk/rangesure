// Server-only OpenRouteService helpers. Upstream error bodies are logged, never returned.
import { PublicError } from './apiGuard';

const PELIAS = 'https://api.heigit.org/pelias/v1';
const TIMEOUT_MS = 12_000;

export function orsKey() {
  const key = process.env.ORS_KEY;
  if (!key) {
    console.error('ORS_KEY is not set.');
    throw new PublicError('Route planning is not available right now.', 503);
  }
  return key;
}

async function orsFetch(label, url, init = {}) {
  let res;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (err) {
    console.error(`${label}: ${err.name}`);
    throw new PublicError('The map service took too long to answer. Please try again.', 504);
  }
  if (res.ok) return res.json();
  console.error(`${label} answered ${res.status}:`, (await res.text().catch(() => '')).slice(0, 300));
  if (res.status === 429) throw new PublicError('The map service is busy. Please try again in a minute.', 503);
  return { failed: res.status };
}

function pelias(endpoint, params) {
  const query = new URLSearchParams({ api_key: orsKey(), ...params });
  return orsFetch(`ORS ${endpoint}`, `${PELIAS}/${endpoint}?${query}`);
}

export async function geocodePlace(text) {
  const data = await pelias('search', { text, 'boundary.country': 'IN', size: '1' });
  if (data.failed) throw new PublicError(`Could not look up "${text}". Please try again.`);
  const feature = data.features?.[0];
  if (!feature) throw new PublicError(`No place in India found for "${text}". Check the spelling.`, 404);
  const [lon, lat] = feature.geometry.coordinates;
  return { lat, lon, label: feature.properties?.label || text };
}

// ORS's autocomplete is tuned for partial input: faster and more forgiving than search.
export async function autocompletePlaces(text) {
  const data = await pelias('autocomplete', { text, 'boundary.country': 'IN', size: '6' });
  const seen = new Set();
  return (data.features || [])
    .map((f) => ({
      label: f.properties?.label || f.properties?.name,
      lat: f.geometry.coordinates[1],
      lon: f.geometry.coordinates[0],
    }))
    .filter((s) => s.label && !seen.has(s.label) && seen.add(s.label));
}

// Nearest place name to a point, so driver notes can name a real town.
export async function reverseGeocode({ lat, lon }) {
  const data = await pelias('reverse', { 'point.lon': String(lon), 'point.lat': String(lat), size: '1' });
  const place = data.features?.[0]?.properties;
  if (!place) throw new PublicError('No place found near that point.', 404);
  return { label: place.label || place.name || null };
}

export async function truckRoute(start, end) {
  const data = await orsFetch(
    'ORS directions',
    'https://api.heigit.org/openrouteservice/v2/directions/driving-hgv/geojson',
    {
      method: 'POST',
      headers: { Authorization: orsKey(), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        coordinates: [
          [start.lon, start.lat],
          [end.lon, end.lat],
        ],
        elevation: true,
        instructions: false,
      }),
    }
  );
  const feature = data.features?.[0];
  // ORS leaves distance out of the summary when both points snap to the same spot.
  const { distance = 0, duration = 0 } = feature?.properties?.summary || {};
  if (!feature?.geometry?.coordinates?.length) {
    throw new PublicError('No truck route was found between those two places. Try a nearby town or main road.', 404);
  }
  return { distance_m: distance, duration_s: duration, coordinates: feature.geometry.coordinates };
}
