'use client';
import { accuracy, MIN_OWN_TRIPS, ownCorrection } from '@/lib/ownTrips';
import { useSettings } from '@/lib/settingsContext';
import { fmtNum } from '@/lib/format';
import { Card } from '@/components/ui/card';
import { InfoHint } from '@/components/ui/info-hint';

// What the driver's own arrival readings say about the estimates, and what they changed.
export default function OwnTripsCard({ trips }) {
  const { vehicle } = useSettings();
  const acc = accuracy(trips);
  const own = ownCorrection(trips, vehicle);
  const pct = Math.round((own.factor - 1) * 100);
  const left = MIN_OWN_TRIPS - own.trips;

  let learned;
  if (left > 0) {
    learned = `Add ${left} more ${left === 1 ? 'trip' : 'trips'} with the ${vehicle.name} and its estimates start to adjust to what you record.`;
  } else if (pct === 0) {
    learned = `Your ${own.trips} trips with the ${vehicle.name} match the model, so its estimates stay as they are.`;
  } else {
    learned = `From your ${own.trips} trips with the ${vehicle.name}, its energy estimates are now ${Math.abs(pct)}% ${pct > 0 ? 'higher' : 'lower'}.`;
  }

  return (
    <Card className="mb-4 p-5">
      <div className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-accent">
        Estimates against your real trips
        <InfoHint label="How does this work?">
          The battery used on each trip is compared with what was estimated. After {MIN_OWN_TRIPS} trips with the same truck, new
          plans for it are adjusted by the average difference. The change is cautious at first and grows as you add trips. If you
          edit the truck on Settings, it starts again.
        </InfoHint>
      </div>
      <p className="mt-2 text-[15px] leading-relaxed text-foreground">
        {acc
          ? `Over ${acc.trips} recorded ${acc.trips === 1 ? 'trip' : 'trips'}, the estimate was off by ${fmtNum(acc.average, 1)} battery points on average. ${acc.within5} of ${acc.trips} came within 5 points.`
          : 'After a trip, add the battery level you arrived with to see how close the estimate was.'}
      </p>
      <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{learned}</p>
    </Card>
  );
}
