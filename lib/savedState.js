// Checks what comes back from localStorage before the app trusts it: another version of the
// app, a browser extension or a half-finished write can leave anything there.
import { DEFAULT_VEHICLE, VEHICLES } from '@/config';
import { isRecorded, trimTrips } from './ownTrips';

const between = (min, max) => (n) => typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max;

// Divisors in the physics model (battery, drivetrain efficiency) may never be 0.
export const VEHICLE_LIMITS = {
  battery_kWh: [1, 2000],
  m_empty: [1, 60000],
  Crr: [0, 0.1],
  Cd: [0, 2],
  A: [0.1, 20],
  eta_dt: [0.01, 1],
  eta_regen: [0, 1],
  P_aux: [0, 50000],
  reserve_pct: [0, 90],
};
export const TARIFF_MAX = 100;

export function readSettings(raw) {
  const saved = JSON.parse(raw) || {};
  const out = {};
  const preset = VEHICLES.find((v) => v.name === saved.vehicle?.name);
  if (preset) {
    out.vehicle = { ...DEFAULT_VEHICLE, ...preset };
    for (const [key, [min, max]] of Object.entries(VEHICLE_LIMITS)) {
      if (between(min, max)(saved.vehicle[key])) out.vehicle[key] = saved.vehicle[key];
    }
  }
  if (between(0, TARIFF_MAX)(saved.tariff)) out.tariff = saved.tariff;
  if (between(1, 2000)(saved.chargerKW)) out.chargerKW = saved.chargerKW;
  if (between(0, 1)(saved.margin)) out.margin = saved.margin;
  if (between(0, 1000)(saved.disruptionCostPerKm)) out.disruptionCostPerKm = saved.disruptionCostPerKm;
  return out;
}

export function readTrips(raw, max) {
  const saved = JSON.parse(raw);
  if (!Array.isArray(saved)) return [];
  const trips = saved
    .filter((t) => t && typeof t.id === 'string' && Number.isFinite(t.timestamp) && typeof t.origin === 'string' && typeof t.destination === 'string')
    // An arrival reading that does not add up is dropped; the trip itself is kept.
    .map((t) => (t.actual && !isRecorded(t) ? { ...t, actual: null } : t));
  return trimTrips(trips, max);
}
