import { describe, expect, it } from 'vitest';
import { DEFAULT_VEHICLE, VEHICLES } from '@/config';
import { chargerSearch, computeTrip, weatherPoints } from '@/lib/tripEngine';
import { planChargingStops } from '@/lib/chargingPlan';
import { priceGuarantee } from '@/lib/guarantee';
import { readSettings, readTrips } from '@/lib/savedState';
import { haversineKm } from '@/lib/utils';

// A straight road east: the first tenth has 90% of the points, as a ghat section would.
const KM_PER_DEG = haversineKm(20, 75, 20, 76);
function road(km) {
  const at = (f) => [75 + (km * f) / KM_PER_DEG, 20, 100];
  const coordinates = [
    ...Array.from({ length: 900 }, (_, i) => at((i / 900) * 0.1)),
    ...Array.from({ length: 101 }, (_, i) => at(0.1 + (i / 100) * 0.9)),
  ];
  return { coordinates, distance_m: km * 1000, duration_s: (km / 50) * 3600 };
}
const trip = (km, batteryPct = 100, params = DEFAULT_VEHICLE) =>
  computeTrip({ routeData: road(km), payloadKg: 4000, batteryPct, tariff: 8.5, params });
const plan = (r, chargers, startSocPct) =>
  planChargingStops({
    perSeg: r.perSeg,
    calibrationFactor: r.calibration_factor,
    chargers,
    batteryKwh: 200,
    startSocPct,
    reservePct: 10,
    chargerKW: 120,
  });
const chargerAt = (km, id = km) => ({ id, title: `C${km}`, lat: 20, lon: 75 + km / KM_PER_DEG, max_power_kw: 60 });

describe('points along a route', () => {
  it('are placed by distance, not by how dense the geometry is', () => {
    const points = weatherPoints(road(300));
    points.forEach((p, i) => {
      expect(p.at_km).toBeCloseTo(100 * i, 0);
      expect(haversineKm(20, 75, p.lat, p.lon)).toBeCloseTo(p.at_km, 0);
    });
  });

  it.each([20, 156, 570, 1200])('cover a %i km route without gaps', (km) => {
    const { points, radius_km } = chargerSearch(road(km));
    expect(points.length).toBeLessThanOrEqual(20);
    for (let i = 1; i < points.length; i++) {
      expect(haversineKm(points[i - 1].lat, points[i - 1].lon, points[i].lat, points[i].lon)).toBeLessThan(2 * radius_km);
    }
  });
});

describe('computeTrip', () => {
  it('breaks the energy into parts that add up to the total', () => {
    const r = trip(156);
    const sum = Object.values(r.breakdown_kwh).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(r.total_kWh, 6);
  });

  it('orders the scenarios and never gains energy on a flat road', () => {
    const { best, expected, worst } = trip(156).scenarios;
    expect(best.kWh_per_km).toBeGreaterThan(0);
    expect(best.kWh_per_km).toBeLessThanOrEqual(expected.kWh_per_km);
    expect(worst.kWh_per_km).toBeGreaterThan(expected.kWh_per_km);
  });

  it.each(VEHICLES.map((v) => [v.name, v]))('gives finite numbers for the %s', (_, v) => {
    const r = trip(80, 100, { ...DEFAULT_VEHICLE, ...v });
    for (const key of ['kWh_per_km', 'predicted_full_range_km', 'arrival_soc_pct', 'cost_per_km']) expect(r[key]).toSatisfy(Number.isFinite);
  });
});

describe('planChargingStops', () => {
  it('plans no stop when the battery lasts', () => {
    expect(plan(trip(80), [chargerAt(40)], 100)).toMatchObject({ status: 'ok', stops: [] });
  });

  it('keeps the reserve at every stop and on arrival', () => {
    const p = plan(trip(400), [40, 90, 130, 190, 240, 300, 350].map((km) => chargerAt(km)), 90);
    expect(p.status).toBe('needs-stop');
    for (const s of p.stops) expect(s.arrival_soc_pct).toBeGreaterThanOrEqual(10);
    expect(p.final_arrival_soc_pct).toBeGreaterThanOrEqual(10 - 1e-9);
  });

  it('reports where the reserve is reached when there is no charger', () => {
    const p = plan(trip(400), [], 50);
    expect(p.status).toBe('infeasible');
    expect(p.reserve_hit_km).toBeGreaterThan(0);
    expect(p.reserve_hit_km).toBeLessThan(400);
  });

  it('still sees chargers near the destination of a very long route', () => {
    const km = 620;
    const chargers = Array.from({ length: 41 }, (_, i) => chargerAt(5 + i * 15));
    expect(plan(trip(km), chargers, 100).status).toBe('needs-stop');
  });
});

describe('a route over a pass', () => {
  // 60 km up to 1,800 m and 60 km back down: the lowest battery is at the top, not on arrival
  const pass = (() => {
    const km = 120;
    const coordinates = Array.from({ length: 601 }, (_, i) => {
      const f = i / 600;
      return [75 + (km * f) / KM_PER_DEG, 20, 1800 * (1 - Math.abs(2 * f - 1))];
    });
    return { coordinates, distance_m: km * 1000, duration_s: (km / 40) * 3600 };
  })();
  const over = (batteryPct) => computeTrip({ routeData: pass, payloadKg: 5000, batteryPct, tariff: 8.5, params: DEFAULT_VEHICLE });
  const full = over(100);
  const needAtTop = 100 - full.lowest_soc_pct;
  const needOnArrival = 100 - full.arrival_soc_pct;
  // Enough to arrive above the 10% reserve, not enough to stay above it at the top
  const start = 10 + (needAtTop + needOnArrival) / 2;

  it('uses more on the way than it does by the end', () => {
    expect(needAtTop).toBeGreaterThan(needOnArrival + 1);
  });

  it('is not called fine when the reserve is used at the top', () => {
    const r = over(start);
    expect(r.arrival_soc_pct).toBeGreaterThan(10);
    expect(r.lowest_soc_pct).toBeLessThan(10);
    expect(plan(r, [], start)).toMatchObject({ status: 'infeasible' });
    expect(plan(r, [], start).reserve_hit_km).toBeLessThan(61);
  });

  it('charges before the climb when there is a charger', () => {
    const p = plan(over(start), [chargerAt(10)], start);
    expect(p.status).toBe('needs-stop');
    expect(p.stops[0].depart_soc_pct).toBeGreaterThan(start - 20);
  });
});

describe('priceGuarantee', () => {
  const args = { expected_kwh_per_km: 0.95, best_kwh_per_km: 0.85, worst_kwh_per_km: 1.15, tariff: 8.5, guarantee_pct: 96, corridor_trips: 1500 };

  it('has parts that add up exactly to the price', () => {
    const p = priceGuarantee(args);
    expect(p.expected_cost_per_km + p.risk_cost_per_km + p.disruption_load_per_km + p.margin_per_km).toBeCloseTo(p.committed_price_per_km, 10);
  });

  it('gets cheaper with more history and refuses with too little', () => {
    expect(priceGuarantee({ ...args, corridor_trips: 5000 }).committed_price_per_km).toBeLessThan(priceGuarantee(args).committed_price_per_km);
    expect(priceGuarantee({ ...args, corridor_trips: 50 }).underwritable).toBe(false);
  });
});

describe('saved data', () => {
  it('ignores values that would break the model', () => {
    const s = readSettings(JSON.stringify({ vehicle: { name: 'e-ICV 11T', battery_kWh: 0, eta_dt: -1, Cd: 0.8 }, tariff: 'x', margin: 9 }));
    expect(s.vehicle).toMatchObject({ battery_kWh: 200, eta_dt: 0.85, Cd: 0.8 });
    expect(s).not.toHaveProperty('tariff');
    expect(s).not.toHaveProperty('margin');
    expect(readSettings(JSON.stringify({ vehicle: { name: 'Old truck' } }))).toEqual({});
  });

  it('drops anything that is not a list of trips', () => {
    expect(readTrips('{"a":1}', 50)).toEqual([]);
    const bad = { id: '1', timestamp: 1, origin: 'A', destination: 'B', actual: { start_pct: 'x' } };
    expect(readTrips(JSON.stringify([bad]), 50)[0].actual).toBeNull();
    expect(readTrips('[null,{"id":"1","timestamp":1,"origin":"A","destination":"B"},{"id":2}]', 50)).toHaveLength(1);
  });
});
