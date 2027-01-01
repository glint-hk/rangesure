'use client';
import { useState } from 'react';
import { BatteryMedium, Pencil } from 'lucide-react';
import { checkActual, isRecorded, missPts } from '@/lib/ownTrips';
import { fmtRound } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { Field, INPUT_CLASS } from '@/components/ui/field';
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet';

const toNumber = (text) => (text.trim() === '' ? NaN : Number(text));

function missText(trip) {
  const pts = Math.round(missPts(trip));
  if (pts === 0) return 'as expected';
  return `used ${Math.abs(pts)} ${Math.abs(pts) === 1 ? 'point' : 'points'} ${pts > 0 ? 'more' : 'less'}`;
}

function ArrivalForm({ trip, onSave }) {
  const saved = isRecorded(trip) ? trip.actual : null;
  const [start, setStart] = useState(String(saved?.start_pct ?? trip.battery ?? ''));
  const [arrival, setArrival] = useState(String(saved?.arrival_pct ?? ''));
  // A planned stop usually means energy was added, so it has to be typed rather than assumed.
  const [charged, setCharged] = useState(String(saved?.charged_kWh ?? (trip.stops > 0 ? '' : 0)));
  const [error, setError] = useState(null);

  const submit = (e) => {
    e.preventDefault();
    const actual = { start_pct: toNumber(start), arrival_pct: toNumber(arrival), charged_kWh: toNumber(charged) };
    const problem = checkActual(trip, actual);
    if (problem) setError(problem);
    else onSave(actual);
  };
  const box = (id, value, set, more) => (
    <input
      id={id}
      type="number"
      inputMode="decimal"
      step="any"
      value={value}
      onChange={(e) => {
        set(e.target.value);
        setError(null);
      }}
      onWheel={(e) => e.currentTarget.blur()}
      className={INPUT_CLASS}
      {...more}
    />
  );

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4 overflow-y-auto p-0.5">
      <p className="text-[13px] leading-relaxed text-muted-foreground">
        <span className="font-medium text-foreground">
          {trip.origin} → {trip.destination}
        </span>{' '}
        · {trip.vehicleName} · {Number(trip.payload).toLocaleString('en-IN')} kg. If the truck or load was different, plan the
        trip again with the right ones first.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Battery at start (%)">{(id) => box(id, start, setStart)}</Field>
        <Field label="Battery on arrival (%)">{(id) => box(id, arrival, setArrival, { 'data-first': '' })}</Field>
      </div>
      <Field
        label="Energy added on the way (kWh)"
        hint="The kWh shown on the charger's screen or receipt, added up over all stops. Enter 0 if you did not charge."
      >
        {(id) => box(id, charged, setCharged, trip.planned_charge_kWh > 0 ? { placeholder: `About ${Math.round(trip.planned_charge_kWh)} was planned` } : {})}
      </Field>
      {error && (
        <p role="alert" className="rounded-lg border border-danger/30 bg-danger/[0.06] px-3 py-2 text-[13px] text-danger">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" className="flex-1">
          Save
        </Button>
        {saved && (
          <Button type="button" variant="secondary" onClick={() => onSave(null)}>
            Remove
          </Button>
        )}
      </div>
    </form>
  );
}

// Lets the driver say what the battery really showed at the end of a saved trip. The
// comparison, and what the app learns from it, live in lib/ownTrips.js.
export default function ArrivalEntry({ trip, onSave }) {
  const [open, setOpen] = useState(false);
  const recorded = isRecorded(trip);
  const route = `${trip.origin} to ${trip.destination}`;

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <button
          type="button"
          aria-label={recorded ? `Arrived with ${fmtRound(trip.actual.arrival_pct)}%, ${missText(trip)}. Edit, ${route}` : `Add arrival battery, ${route}`}
          className="-ml-1 mt-0.5 inline-flex min-h-7 items-center gap-1.5 rounded-md px-1 text-xs font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
        >
          {recorded ? (
            <>
              <span className="font-normal text-muted-foreground">
                Arrived with <span className="tabular font-semibold text-foreground">{fmtRound(trip.actual.arrival_pct)}%</span>, {missText(trip)}
              </span>
              <Pencil className="h-3 w-3" aria-hidden="true" />
            </>
          ) : (
            <>
              <BatteryMedium className="h-3.5 w-3.5" aria-hidden="true" />
              Add arrival battery
            </>
          )}
        </button>
      </SheetTrigger>
      <SheetContent
        title="How did the trip go?"
        aria-describedby={undefined}
        className="sm:mx-auto sm:max-w-md sm:border-x"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          e.currentTarget.querySelector('[data-first]')?.focus();
        }}
      >
        <ArrivalForm
          trip={trip}
          onSave={(actual) => {
            onSave(actual);
            setOpen(false);
          }}
        />
      </SheetContent>
    </Sheet>
  );
}
