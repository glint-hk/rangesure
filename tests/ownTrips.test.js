import { describe, expect, it } from 'vitest';
import { DEFAULT_VEHICLE } from '@/config';
import { accuracy, canRecord, checkActual, isRecorded, missPts, ownCorrection, trimTrips, truckKey } from '@/lib/ownTrips';
import { computeTrip } from '@/lib/tripEngine';

// A trip estimated to use 100 kWh, half of the 200 kWh battery.
const saved = (used, more = {}) => ({
  id: String(Math.random()),
  truckKey: truckKey(DEFAULT_VEHICLE),
  battery_kWh: 200,
  model_kWh: 100,
  expected_kWh: 100,
  actual: { start_pct: 100, arrival_pct: 100 - used / 2, charged_kWh: 0 },
  ...more,
});
const factor = (trips, vehicle = DEFAULT_VEHICLE) => ownCorrection(trips, vehicle).factor;

describe('the correction from own trips', () => {
  it('waits for three trips of the same truck', () => {
    expect(ownCorrection([saved(120), saved(120)], DEFAULT_VEHICLE)).toEqual({ factor: 1, trips: 2 });
    expect(factor([saved(120), saved(120), saved(120)])).toBeGreaterThan(1);
    expect(factor([saved(120), saved(120), saved(120)], { ...DEFAULT_VEHICLE, Cd: 0.8 })).toBe(1);
  });

  it('is cautious at first and approaches what was seen', () => {
    const few = factor(Array.from({ length: 3 }, () => saved(120)));
    const many = factor(Array.from({ length: 40 }, () => saved(120)));
    expect(few).toBeCloseTo(Math.sqrt(1.2), 6);
    expect(many).toBeGreaterThan(few);
    expect(many).toBeLessThan(1.2);
    expect(many).toBeGreaterThan(1.18);
  });

  it('does not feed on its own output', () => {
    // Same reality, but the estimate shown already included a correction.
    const corrected = Array.from({ length: 5 }, () => saved(120, { expected_kWh: 115 }));
    expect(factor(corrected)).toBe(factor(Array.from({ length: 5 }, () => saved(120))));
  });

  it('counts energy added on the way', () => {
    const t = saved(0, { actual: { start_pct: 60, arrival_pct: 40, charged_kWh: 80 } });
    expect(isRecorded(t)).toBe(true);
    expect(missPts(t)).toBeCloseTo(10, 6); // 120 kWh used against 100
  });

  it('scales every figure of a new plan, and the parts still add up', () => {
    const coordinates = Array.from({ length: 200 }, (_, i) => [75 + i * 0.007, 20, 100]);
    const args = { routeData: { coordinates, distance_m: 146000, duration_s: 10500 }, payloadKg: 4000, batteryPct: 100, tariff: 8.5, params: DEFAULT_VEHICLE };
    const before = computeTrip(args);
    const after = computeTrip({ ...args, ownFactor: 1.1 });
    expect(after.total_kWh).toBeCloseTo(before.total_kWh * 1.1, 6);
    expect(after.scenarios.worst.kWh_per_km).toBeCloseTo(before.scenarios.worst.kWh_per_km * 1.1, 6);
    expect(after.model_kWh_per_km).toBeCloseTo(before.kWh_per_km, 6);
    expect(Object.values(after.breakdown_kwh).reduce((a, b) => a + b, 0)).toBeCloseTo(after.total_kWh, 6);
    expect(after.lowest_soc_pct).toBeLessThan(before.lowest_soc_pct);
  });
});

describe('an arrival reading', () => {
  const check = (start_pct, arrival_pct, charged_kWh = 0) => checkActual(saved(100), { start_pct, arrival_pct, charged_kWh });

  it('is refused when it cannot be right', () => {
    expect(check(100, 50)).toBeNull();
    expect(check(100, NaN)).toMatch(/between 0 and 100/);
    expect(check(100, 101)).toMatch(/between 0 and 100/);
    expect(check(100, 50, NaN)).toMatch(/energy added/);
    expect(check(50, 60)).toMatch(/not lower/);
    expect(check(100, 95)).toMatch(/Check the numbers/);
  });

  it('is not offered for older or very short trips', () => {
    expect(canRecord({ id: '1', origin: 'A', destination: 'B' })).toBe(false);
    expect(canRecord(saved(8, { model_kWh: 8 }))).toBe(false);
  });
});

it('reports how far off the shown estimates were', () => {
  expect(accuracy([])).toBeNull();
  expect(accuracy([saved(104), saved(80), saved(0, { actual: null })])).toEqual({ trips: 2, average: 6, within5: 1 });
});

describe('trimming the history', () => {
  const plain = () => saved(0, { actual: null });
  it('lets older trips without a reading go first', () => {
    const old = saved(100);
    const kept = trimTrips([plain(), plain(), plain(), plain(), old], 4);
    expect(kept).toHaveLength(4);
    expect(kept).toContain(old);
  });
  it('always keeps a new trip, even when every other one has a reading', () => {
    const fresh = plain();
    const kept = trimTrips([fresh, ...Array.from({ length: 4 }, () => saved(100))], 4);
    expect(kept).toHaveLength(4);
    expect(kept[0]).toBe(fresh);
  });
});
