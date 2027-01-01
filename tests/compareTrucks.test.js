import { describe, expect, it } from 'vitest';
import { DEFAULT_VEHICLE, SHARED_PARAMS, VEHICLES } from '@/config';
import { compareTrucks } from '@/lib/compareTrucks';
import { computeTrip } from '@/lib/tripEngine';

const coordinates = Array.from({ length: 300 }, (_, i) => [75 + i / 200, 20, 100 + 300 * Math.sin(i / 30) ** 2]);
const routeData = { coordinates, distance_m: 150_000, duration_s: 3 * 3600 };
const trucks = VEHICLES.map((v) => ({ ...SHARED_PARAMS, ...v }));
const compare = (over = {}) => compareTrucks({ trucks, routeData, samples: [], chargers: [], payloadKg: 4000, batteryPct: 100, tariff: 8.5, chargerKW: 120, ...over });

describe('comparing trucks', () => {
  it('gives the chosen truck the same numbers as the trip itself', () => {
    const r = computeTrip({ routeData, payloadKg: 4000, batteryPct: 100, tariff: 8.5, params: DEFAULT_VEHICLE });
    const row = compare().find((t) => t.name === DEFAULT_VEHICLE.name);
    expect(row.cost_per_km).toBeCloseTo(r.cost_per_km, 9);
    expect(row.arrival_soc_pct).toBeCloseTo(r.arrival_soc_pct, 6);
  });
  it('does not work out a trip for a truck that cannot carry the load', () => {
    expect(compare()[0]).toEqual({ name: 'e-SCV 1.5T', status: 'too-heavy', payload_max_kg: 750 });
  });
  it('names a starting charge that really holds on a bad day, and not one point less', () => {
    const { start_pct_needed: pct } = compare().find((t) => t.name === DEFAULT_VEHICLE.name);
    const worst = (batteryPct) => computeTrip({ routeData, payloadKg: 4000, batteryPct, tariff: 8.5, params: DEFAULT_VEHICLE }).scenarios.worst.feasible;
    expect(pct).toBeLessThanOrEqual(100);
    expect(worst(pct)).toBe(true);
    expect(worst(pct - 1)).toBe(false);
    // and it does not depend on what the battery box says
    expect(compare({ batteryPct: 40 }).find((t) => t.name === DEFAULT_VEHICLE.name).start_pct_needed).toBe(pct);
  });
  it('says so when no full battery is enough', () => {
    const long = { coordinates: coordinates.map(([, lat, up], i) => [75 + i / 50, lat, up]), distance_m: 620_000, duration_s: 12 * 3600 };
    expect(compare({ routeData: long })[1]).toMatchObject({ status: 'not-possible', start_pct_needed: null });
  });
});
