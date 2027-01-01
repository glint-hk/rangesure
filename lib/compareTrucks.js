// The planned trip run again for every truck class, so the one that suits it is easy to see.
// Pure, and uses the same engine and charging planner as the verdict: the row for the chosen
// truck always matches the numbers above it.
import { computeTrip } from './tripEngine';
import { planChargingStops } from './chargingPlan';
import { ownCorrection } from './ownTrips';

/** @param trucks full parameter sets, including reserve_pct */
export function compareTrucks({ trucks, routeData, samples, chargers, payloadKg, batteryPct, tariff, chargerKW, trips = [] }) {
  return trucks.map((params) => {
    if (payloadKg > params.payload_max_kg) return { name: params.name, status: 'too-heavy', payload_max_kg: params.payload_max_kg };
    const r = computeTrip({ routeData, samples, payloadKg, batteryPct, tariff, params, ownFactor: ownCorrection(trips, params).factor });
    const plan = planChargingStops({
      perSeg: r.perSeg,
      calibrationFactor: r.calibration_factor,
      chargers,
      batteryKwh: params.battery_kWh,
      startSocPct: batteryPct,
      reservePct: params.reserve_pct,
      chargerKW,
    });
    // How full the battery must be to stay above the reserve without a stop, even on a bad day.
    // Starting fuller moves the whole battery line up by the same number of points.
    const needed = Math.ceil(batteryPct - r.scenarios.worst.lowest_soc_pct + params.reserve_pct);
    return {
      name: params.name,
      status: plan.status === 'ok' ? 'no-stop' : plan.status === 'needs-stop' ? 'stops' : 'not-possible',
      stops: plan.stops.length,
      arrival_soc_pct: plan.final_arrival_soc_pct,
      charge_min: plan.total_charge_minutes,
      cost_per_km: r.cost_per_km,
      // Cost of moving each tonne one km: what makes a big truck worth it, or not
      cost_per_tonne_km: payloadKg > 0 ? r.cost_per_km / (payloadKg / 1000) : null,
      start_pct_needed: needed <= 100 ? Math.max(needed, params.reserve_pct) : null,
    };
  });
}
