'use client';
import { Button } from '@/components/ui/button';

export default function ErrorPage({ reset }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-start justify-center gap-4 px-6">
      <h1 className="font-display text-[34px] leading-tight">Something went wrong on this screen</h1>
      <p className="text-sm leading-relaxed text-muted-foreground">
        Your saved trips and settings are safe in this browser. Try again, or reload the page if it keeps happening.
      </p>
      <Button type="button" onClick={reset}>Try again</Button>
    </main>
  );
}
