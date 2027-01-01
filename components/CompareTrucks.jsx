'use client';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { InfoHint } from '@/components/ui/info-hint';
import { cn } from '@/lib/utils';

const verdict = (t, chargersUnknown) =>
  ({
    'no-stop': { variant: 'success', label: 'No stop needed' },
    stops: { variant: 'warning', label: t.stops === 1 ? '1 charging stop' : `${t.stops} charging stops` },
    'not-possible': chargersUnknown ? { variant: 'warning', label: 'Charger data missing' } : { variant: 'danger', label: "Can't finish it" },
    'too-heavy': { variant: 'muted', label: 'Load too heavy' },
  })[t.status];

function Figure({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="tabular mt-0.5 text-[15px] font-medium text-foreground">{children}</dd>
    </div>
  );
}

export default function CompareTrucks({ trucks, selected, payloadKg, batteryPct, reservePct, chargersUnknown, onSelect }) {
  return (
    <Card className="p-5 sm:p-7">
      <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <h2 className="font-display flex items-center gap-2 text-[28px] font-semibold leading-none text-foreground">
          Which truck suits this trip?
          <InfoHint label="About the comparison">
            The same route, weather, load and starting battery, worked out for each truck class with the same model as
            the verdict above. Truck physics settings are estimates, so treat close results as equal.
          </InfoHint>
        </h2>
        <p className="text-[13px] text-muted-foreground">
          {payloadKg.toLocaleString('en-IN')} kg, starting at {batteryPct}%
        </p>
      </div>
      <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        {trucks.map((t) => {
          const v = verdict(t, chargersUnknown);
          const on = t.name === selected;
          return (
            <li key={t.name} className={cn('flex flex-col rounded-xl border p-4', on ? 'border-primary/50 bg-primary/[0.05]' : 'border-border bg-background/40')}>
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-[15px] font-semibold text-foreground">{t.name}</h3>
                <Badge variant={v.variant}>{v.label}</Badge>
              </div>
              {t.status === 'too-heavy' ? (
                <p className="mt-4 flex-1 text-[13px] leading-relaxed text-muted-foreground">It can carry up to {t.payload_max_kg.toLocaleString('en-IN')} kg.</p>
              ) : (
                <dl className="mt-4 grid flex-1 grid-cols-2 gap-x-3 gap-y-3.5">
                  <Figure label="Energy cost">₹{t.cost_per_km.toFixed(2)}/km</Figure>
                  <Figure label="Per tonne">{t.cost_per_tonne_km === null ? '–' : `₹${t.cost_per_tonne_km.toFixed(2)}/km`}</Figure>
                  <Figure label="Arrives with">{t.status === 'not-possible' ? '–' : `${Math.round(Math.max(0, t.arrival_soc_pct))}%`}</Figure>
                  <Figure label="Safe start, no stop">{t.start_pct_needed === null ? 'Needs a stop' : `${t.start_pct_needed}% or more`}</Figure>
                </dl>
              )}
              {on ? (
                <p className="mt-4 flex h-10 items-center text-[13px] font-medium text-primary">The truck above</p>
              ) : (
                <button type="button" onClick={() => onSelect(t.name)} disabled={t.status === 'too-heavy'} className="mt-4 h-10 rounded-lg border border-border text-[13px] font-medium text-foreground transition-colors hover:border-primary/50 disabled:cursor-not-allowed disabled:text-muted-foreground disabled:hover:border-border">
                  Use the {t.name}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-4 text-[13px] leading-relaxed text-muted-foreground">
        Safe start is the charge that keeps the battery above the {reservePct}% reserve the whole way, even on a bad day: headwind, heavy air conditioning or heating, and 10% more load.
      </p>
    </Card>
  );
}
