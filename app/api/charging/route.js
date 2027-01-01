import { failure, json, PublicError, readRequest, toPoint } from '@/lib/apiGuard';

// Server-side: Open Charge Map. Key stays server-side (process.env.OCM_KEY).
// Two modes:
//  - { lat, lon, distance_km }   one circle (Charging page: "chargers near this city")
//  - { points: [{lat, lon}], radius_km }   a corridor search along a route: one query per
//    point, merged and de-duplicated, so chargers along the WHOLE route are found instead
//    of only those near its midpoint.
// Matches MAX_SEARCH_POINTS in lib/tripEngine.js.
const MAX_POINTS = 20;

// Current type 30 = DC in OCM's reference data.
const DC_CURRENT_TYPE_ID = 30;

// OCM status type IDs that mean "you can't charge here": 30 temporarily unavailable,
// 100 not operational, 150 planned, 200/210 removed. (compact=true returns IDs, not objects.)
const UNAVAILABLE_STATUS_IDS = new Set([30, 100, 150, 200, 210]);

function isOperational(poi) {
  if (poi.StatusType && typeof poi.StatusType.IsOperational === 'boolean') return poi.StatusType.IsOperational;
  if (poi.StatusTypeID != null) return !UNAVAILABLE_STATUS_IDS.has(poi.StatusTypeID);
  return null;
}

function toStation(poi) {
  const connections = Array.isArray(poi.Connections) ? poi.Connections : [];
  const powers = connections.map((c) => Number(c.PowerKW)).filter((kw) => Number.isFinite(kw) && kw > 0);
  return {
    id: poi.ID,
    title: poi.AddressInfo?.Title || 'Charging station',
    town: poi.AddressInfo?.Town || poi.AddressInfo?.StateOrProvince || null,
    lat: poi.AddressInfo?.Latitude,
    lon: poi.AddressInfo?.Longitude,
    max_power_kw: powers.length ? Math.max(...powers) : null,
    dc: connections.some((c) => c.CurrentTypeID === DC_CURRENT_TYPE_ID || Number(c.PowerKW) >= 25),
    // null = OCM doesn't know; false = explicitly reported not operational.
    operational: isOperational(poi),
    points: poi.NumberOfPoints ?? null,
  };
}

async function queryOcm({ lat, lon }, radiusKm, maxResults) {
  const key = process.env.OCM_KEY;
  const query = new URLSearchParams({
    output: 'json',
    latitude: String(lat),
    longitude: String(lon),
    distance: String(radiusKm),
    distanceunit: 'KM',
    maxresults: String(maxResults),
    compact: 'true',
    verbose: 'false',
    ...(key ? { key } : {}),
  });
  const res = await fetch(`https://api.openchargemap.io/v3/poi?${query}`, { signal: AbortSignal.timeout(12_000) });
  if (!res.ok) throw new PublicError('Charging station lookup failed.');
  const data = await res.json();
  return (Array.isArray(data) ? data : []).map(toStation);
}

const clampRadius = (value, fallback, min, max) => Math.max(min, Math.min(Number(value) || fallback, max));

export async function POST(req) {
  const { body, refused } = await readRequest(req, 'charging', 30);
  if (refused) return refused;

  try {
    let stations;
    // false = some stretches of the route could not be searched, so chargers may be missing.
    let complete = true;
    if (Array.isArray(body.points)) {
      const points = body.points.map(toPoint);
      if (!points.length || points.length > MAX_POINTS || points.includes(null)) {
        return json({ error: `Between 1 and ${MAX_POINTS} valid points are required.` }, 400);
      }
      const radius = clampRadius(body.radius_km, 15, 5, 35);
      const results = await Promise.allSettled(points.map((p) => queryOcm(p, radius, 40)));
      const found = results.filter((r) => r.status === 'fulfilled').flatMap((r) => r.value);
      if (results.every((r) => r.status === 'rejected')) throw new PublicError('Charging station lookup failed.');
      complete = results.every((r) => r.status === 'fulfilled');
      stations = [...new Map(found.filter((s) => s.id != null).map((s) => [s.id, s])).values()];
    } else {
      const point = toPoint(body);
      if (!point) return json({ error: 'A valid lat and lon are required.' }, 400);
      stations = await queryOcm(point, clampRadius(body.distance_km, 50, 10, 100), 30);
    }

    stations = stations.filter((s) => toPoint(s) && s.operational !== false);
    return json({ stations, complete });
  } catch (err) {
    return failure(err, 'Charging station lookup failed.');
  }
}
