// One trip pipeline shared by Plan Trip and Fleet, so the same route always produces the
// same numbers on both screens: route geometry → smoothed segments with per-stretch
// weather → physics model (best / expected / worst) → learned calibration → own-trip correction.
// Pure — no fetch. The fetching lives in the views; this only does the maths.
import { haversineKm } from './utils';
import { buildSegments, totalClimbM } from './segments';
import { runScenarios } from './scenarios';
import { calibrate, explainCalibration, CALIBRATION_TRAINED_ON } from './calibration';

// Weather is sampled at start, ~1/3, ~2/3 and end of the route.
export const WEATHER_SAMPLE_FRACTIONS = [0, 1 / 3, 2 / 3, 1];

// Points at the given fractions of the route's LENGTH. Route geometry is much denser in
// bends than on straights, so picking by array position would put them in the wrong place.
function pointsAlong(coords, fractions) {
  const cum = [0];
  for (let i = 1; i < coords.length; i++) {
    cum.push(cum[i - 1] + haversineKm(coords[i - 1][1], coords[i - 1][0], coords[i][1], coords[i][0]));
  }
  const totalKm = cum[cum.length - 1];
  let i = 1;
  return fractions.map((f) => {
    const at_km = totalKm * f;
    while (i < coords.length - 1 && cum[i] < at_km) i++;
    const [lon1, lat1] = coords[Math.max(0, i - 1)];
    const [lon2, lat2] = coords[Math.min(i, coords.length - 1)];
    const span = cum[i] - cum[i - 1];
    const t = span > 0 ? Math.min(1, Math.max(0, (at_km - cum[i - 1]) / span)) : 0;
    return { at_km, lat: lat1 + t * (lat2 - lat1), lon: lon1 + t * (lon2 - lon1) };
  });
}

export function weatherPoints(routeData) {
  return pointsAlong(routeData.coordinates, WEATHER_SAMPLE_FRACTIONS);
}

// Circles that cover the whole route for a charger search: one every ~30 km up to
// MAX_SEARCH_POINTS, wider apart (with a bigger radius) on longer routes, so that
// neighbouring circles always meet.
const MAX_SEARCH_POINTS = 20;
const SEARCH_SPACING_KM = 30;
const MAX_SEARCH_RADIUS_KM = 35;

export function chargerSearch(routeData) {
  const totalKm = routeData.distance_m / 1000;
  const n = Math.max(2, Math.min(MAX_SEARCH_POINTS, Math.ceil(totalKm / SEARCH_SPACING_KM) + 1));
  const fractions = Array.from({ length: n }, (_, i) => i / (n - 1));
  return {
    points: pointsAlong(routeData.coordinates, fractions).map(({ lat, lon }) => ({ lat, lon })),
    radius_km: Math.min(MAX_SEARCH_RADIUS_KM, Math.max(15, Math.ceil(totalKm / (n - 1) / 2) + 3)),
  };
}

// Re-derives a trip's headline numbers from a (calibrated) kWh/km value — shared by the
// expected result and each best/worst scenario so they all use the same arithmetic.
// `lowest_soc_pct` is the lowest the battery gets on the way. Over a pass that is at the top, not
// on arrival, and it is what has to stay above the reserve.
function deriveFromKwhPerKm(kWh_per_km, dist_km, batteryPct, tariff, params, perSeg, factor) {
  const total_kWh = kWh_per_km * dist_km;
  const battery_kWh = params.battery_kWh > 0 ? params.battery_kWh : 1;
  const arrival_soc_pct = ((battery_kWh * (batteryPct / 100) - total_kWh) / battery_kWh) * 100;
  let used = 0;
  let mostUsed = 0;
  for (const s of perSeg) {
    used += (s.wh * factor) / 1000;
    mostUsed = Math.max(mostUsed, used);
  }
  const lowest_soc_pct = Math.min(arrival_soc_pct, batteryPct - (mostUsed / battery_kWh) * 100);
  return {
    kWh_per_km,
    total_kWh,
    predicted_full_range_km: kWh_per_km > 0 ? battery_kWh / kWh_per_km : Infinity,
    arrival_soc_pct,
    lowest_soc_pct,
    cost_per_km: kWh_per_km * tariff,
    feasible: lowest_soc_pct >= params.reserve_pct,
  };
}

/**
 * @param routeData  { coordinates: [lon, lat, ele][], distance_m, duration_s }
 * @param samples    weather samples [{ at_km, temp_c, temp_factor, wind_ms, wind_from_deg, wet }]
 * @param ownFactor  correction from the user's own recorded trips (lib/ownTrips.js), 1 = none
 */
export function computeTrip({ routeData, samples = [], payloadKg, batteryPct, tariff, params, ownFactor = 1 }) {
  const segments = buildSegments(routeData.coordinates, routeData.distance_m, routeData.duration_s, samples);
  const { best, expected, worst } = runScenarios({
    segments,
    payloadKg,
    battery_pct: batteryPct,
    tariff,
    params,
  });
  const r = expected;

  // Learned calibration: a small correction on top of the physics estimate, fit on
  // synthetic trip history (lib/calibration.js). The CALIBRATED number drives every
  // verdict, range and arrival figure from here on.
  const avg_gradient =
    r.dist_km > 0 ? r.perSeg.reduce((a, s) => a + s.grade_pct * s.distance_m, 0) / (r.dist_km * 1000) : 0;
  const avg_speed_kmh = routeData.duration_s > 0 ? (routeData.distance_m / routeData.duration_s) * 3.6 : 50;
  const temps = samples.map((s) => s.temp_c).filter((t) => Number.isFinite(t));
  const temp_c = temps.length ? temps.reduce((a, t) => a + t, 0) / temps.length : 27;

  const features = { distance_km: r.dist_km, avg_gradient, payload_kg: payloadKg, temp_c, avg_speed_kmh };
  const modelFactor = calibrate(features);
  const factor = modelFactor * ownFactor;

  const calibratedExpected = deriveFromKwhPerKm(r.kWh_per_km * factor, r.dist_km, batteryPct, tariff, params, r.perSeg, factor);

  // Physics breakdown + the learned correction as its own line, so the parts add up to the
  // calibrated total the user sees.
  const physicsTotal = r.total_kWh;
  const breakdown_kwh = { ...r.breakdown_kwh, correction: physicsTotal * (factor - 1) };

  return {
    ...r,
    ...calibratedExpected,
    physics_kWh_per_km: r.kWh_per_km,
    model_kWh_per_km: r.kWh_per_km * modelFactor, // before the own-trip correction
    calibration_factor: factor,
    calibration_features: features,
    calibration_note: explainCalibration(features),
    calibration_trained_on: CALIBRATION_TRAINED_ON,
    breakdown_kwh,
    climb_m: totalClimbM(segments),
    avg_speed_kmh,
    temp_c,
    duration_s: routeData.duration_s,
    scenarios: {
      best: deriveFromKwhPerKm(best.kWh_per_km * factor, r.dist_km, batteryPct, tariff, params, best.perSeg, factor),
      expected: calibratedExpected,
      worst: deriveFromKwhPerKm(worst.kWh_per_km * factor, r.dist_km, batteryPct, tariff, params, worst.perSeg, factor),
    },
  };
}
