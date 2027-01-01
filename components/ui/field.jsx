'use client';
import { useId, useState } from 'react';
import { InfoHint } from '@/components/ui/info-hint';
import { cn } from '@/lib/utils';

export const INPUT_CLASS =
  'h-10 w-full rounded-lg border border-border bg-background/70 px-3 text-[13.5px] text-foreground outline-none transition-colors placeholder:text-muted-foreground hover:border-[#3a3b41] focus:border-accent/60 focus:ring-2 focus:ring-accent/20 aria-[invalid=true]:border-danger/60';

// A label, its (i) explanation and one control. The hint sits OUTSIDE the <label>: a label
// belongs to the first button or input inside it, so a hint in there would take the label
// (and its clicks) away from the input. `children` receives the id to put on the control.
export function Field({ label, hint, className, children }) {
  const id = useId();
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <span className="flex items-center gap-1 text-[13px] font-medium text-foreground">
        <label htmlFor={id}>{label}</label>
        {hint && <InfoHint label={`About ${label}`}>{hint}</InfoHint>}
      </span>
      {children(id)}
    </div>
  );
}

// A number box that can be emptied and retyped. What is being typed stays as typed; only
// valid numbers, held inside min and max, reach `onValue(value, typed)`. An empty or
// unfinished entry goes back to the last good value when the box loses focus.
export function NumberInput({ value, onValue, min = -Infinity, max = Infinity, className, onBlur, ...props }) {
  const [draft, setDraft] = useState(null);
  return (
    <input
      type="number"
      inputMode="decimal"
      min={Number.isFinite(min) ? min : undefined}
      max={Number.isFinite(max) ? max : undefined}
      value={draft ?? value}
      onChange={(e) => {
        setDraft(e.target.value);
        const typed = Number(e.target.value);
        if (e.target.value !== '' && Number.isFinite(typed)) onValue(Math.min(max, Math.max(min, typed)), typed);
      }}
      onBlur={(e) => {
        setDraft(null);
        onBlur?.(e);
      }}
      // Scrolling the page with the pointer over a focused number box must not change it.
      onWheel={(e) => e.currentTarget.blur()}
      className={cn(INPUT_CLASS, className)}
      {...props}
    />
  );
}
