import { failure, json, PublicError, readRequest, toPoint } from '@/lib/apiGuard';

// Server-side: Open-Meteo is keyless. Accepts either one point ({ lat, lon }) or several
// ({ points: [{ lat, lon }] }, fetched in ONE multi-location request) and returns, per
// point, current temperature, wind speed + direction, precipitation, and the derived
// inputs the energy model uses (temp_factor for HVAC load, wet flag for rolling resistance).

// HVAC/aux load multiplier from outside temperature: no extra load in the comfortable
// 16–28 °C band, then +3% per degree beyond it (cabin cooling in Indian summers, heating in
// winter), capped at +60%. Continuous, so 34 °C and 36 °C no longer differ by a 30% jump.
function tempFactor(temp_c) {
  if (!Number.isFinite(temp_c)) return 1;
  const beyond = Math.max(0, Math.abs(temp_c - 22) - 6);
  return Math.min(1.6, 1 + beyond * 0.03);
}

// Light drizzle barely matters; from ~0.5 mm/h the road surface is wet.
const WET_PRECIP_MM = 0.5;

function toSample(current) {
  const temp_c = current?.temperature_2m;
  const wind_kmh = current?.wind_speed_10m ?? 0;
  const precip = current?.precipitation ?? 0;
  return {
    temp_c: Number.isFinite(temp_c) ? temp_c : null,
    wind_kmh,
    wind_ms: wind_kmh / 3.6,
    wind_from_deg: current?.wind_direction_10m ?? null,
    precip,
    wet: precip >= WET_PRECIP_MM,
    temp_factor: tempFactor(temp_c),
  };
}

const MAX_POINTS = 10;

export async function POST(req) {
  const { body, refused } = await readRequest(req, 'weather', 40);
  if (refused) return refused;
  const many = Array.isArray(body.points);
  const points = (many ? body.points : [body]).map(toPoint);
  if (!points.length || points.length > MAX_POINTS || points.includes(null)) {
    return json({ error: `Between 1 and ${MAX_POINTS} valid points are required.` }, 400);
  }

  try {
    const lats = points.map((p) => p.lat.toFixed(4)).join(',');
    const lons = points.map((p) => p.lon.toFixed(4)).join(',');
    const res = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}&current=temperature_2m,wind_speed_10m,wind_direction_10m,precipitation`,
      { signal: AbortSignal.timeout(8_000) }
    );
    if (!res.ok) throw new PublicError('Weather lookup failed.');
    const data = await res.json();
    // Open-Meteo returns a single object for one location, an array for several.
    const samples = (Array.isArray(data) ? data : [data]).map((d) => toSample(d.current));
    if (samples.length !== points.length) throw new PublicError('Weather lookup returned an unexpected answer.');
    return json(many ? { samples } : samples[0]);
  } catch (err) {
    return failure(err, 'Weather lookup failed.');
  }
}
