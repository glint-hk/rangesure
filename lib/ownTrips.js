// Learns from the user's OWN trips: what the battery gauge showed on arrival, compared with
// what the model said the trip would use. Pure: no storage, no fetch.
//
// It sits on top of lib/calibration.js, whose history is simulated. Each truck gets one
// correction (actual ÷ modelled energy), averaged over its recorded trips and pulled towards
// "no change" while there are only a few, so one odd day cannot swing the next plan.
//
// A saved trip carries `model_kWh` (the estimate WITHOUT this correction, so it never learns
// from its own output) and `expected_kWh` (the estimate the user was shown). Both include the
// detours to planned chargers.
export const MIN_OWN_TRIPS = 3; // below this nothing is adjusted
const CAUTION_TRIPS = 3; // counts as this many trips that matched the estimate exactly
// The gauge shows whole percents: on a shorter trip, rounding is most of the signal. Decided
// from the estimate, not the outcome, so that it does not favour trips that used more.
const MIN_MODEL_PCT = 5;
const FULL_WEIGHT_PCT = 20; // trips expected to use at least this much of the battery count fully
const PLAUSIBLE = [0.4, 2.5]; // actual ÷ modelled outside this is a typing error, not a trip

// The figures a truck's estimates are built from. If they are edited on Settings, older trips
// were compared with a different model, so they stop counting towards the correction.
const MODEL_FIELDS = ['battery_kWh', 'm_empty', 'Crr', 'Cd', 'A', 'eta_dt', 'eta_regen', 'P_aux'];
export const truckKey = (vehicle) => [vehicle.name, ...MODEL_FIELDS.map((k) => vehicle[k])].join('|');

const modelPct = (t) => (t.model_kWh / t.battery_kWh) * 100;

/** True when the trip was saved with what is needed to compare it with reality, and is long enough. */
export const canRecord = (t) =>
  t?.battery_kWh > 0 && t.expected_kWh > 0 && typeof t.truckKey === 'string' && modelPct(t) >= MIN_MODEL_PCT;

/** Energy the trip really used, in kWh. */
export const actualKwh = (trip, actual) =>
  ((actual.start_pct - actual.arrival_pct) / 100) * trip.battery_kWh + actual.charged_kWh;

/** A plain-language problem with what was typed, or null if it can be saved. */
export function checkActual(trip, actual) {
  const pct = (n) => Number.isFinite(n) && n >= 0 && n <= 100;
  if (!pct(actual.start_pct) || !pct(actual.arrival_pct)) return 'Enter both battery levels, between 0 and 100%.';
  if (!Number.isFinite(actual.charged_kWh) || actual.charged_kWh < 0) {
    return 'Enter the energy added on the way, or 0 if you did not charge.';
  }
  const used = actualKwh(trip, actual);
  if (used <= 0) {
    return actual.charged_kWh > 0
      ? 'These numbers say the trip used no energy. Check the battery levels.'
      : 'The battery is not lower on arrival. If you charged on the way, enter the energy added.';
  }
  const ratio = used / trip.model_kWh;
  if (ratio < PLAUSIBLE[0] || ratio > PLAUSIBLE[1]) {
    return `That means the trip used ${Math.round(used)} kWh, but about ${Math.round(trip.expected_kWh)} kWh was expected. Check the numbers.`;
  }
  return null;
}

export const isRecorded = (t) => canRecord(t) && Boolean(t.actual) && checkActual(t, t.actual) === null;

/**
 * @returns { factor, trips }: multiply the model's energy by `factor`. It stays 1 until this
 * truck has MIN_OWN_TRIPS recorded trips.
 */
export function ownCorrection(history, vehicle) {
  const key = truckKey(vehicle);
  const usable = history.filter((t) => t.truckKey === key && isRecorded(t));
  if (usable.length < MIN_OWN_TRIPS) return { factor: 1, trips: usable.length };
  let sum = 0;
  let weight = CAUTION_TRIPS;
  for (const t of usable) {
    const w = Math.min(1, modelPct(t) / FULL_WEIGHT_PCT);
    // Averaged as logs, so twice as much and half as much cancel out.
    sum += w * Math.log(actualKwh(t, t.actual) / t.model_kWh);
    weight += w;
  }
  return { factor: Math.exp(sum / weight), trips: usable.length };
}

/**
 * How far the estimate shown was from reality, in battery points: + means the truck used more.
 * Compares energy, so a different start level or an extra charge does not count as a miss.
 */
export const missPts = (t) => ((actualKwh(t, t.actual) - t.expected_kWh) / t.battery_kWh) * 100;

export function accuracy(history) {
  const misses = history.filter(isRecorded).map((t) => Math.abs(missPts(t)));
  if (!misses.length) return null;
  return {
    trips: misses.length,
    average: misses.reduce((a, m) => a + m, 0) / misses.length,
    within5: misses.filter((m) => m <= 5).length,
  };
}

/**
 * Keeps at most `max` trips, newest first. Older trips without an arrival reading go first, but
 * the newest half always stays, so there is room for trips still waiting for their reading.
 */
export function trimTrips(trips, max) {
  let extra = trips.length - max;
  if (extra <= 0) return trips;
  const drop = new Set();
  for (let i = trips.length - 1; i >= max / 2 && extra > 0; i--) {
    if (!isRecorded(trips[i])) {
      drop.add(i);
      extra--;
    }
  }
  return trips.filter((_, i) => !drop.has(i)).slice(0, max);
}
