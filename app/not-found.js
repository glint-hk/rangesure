import Link from 'next/link';
import { Button } from '@/components/ui/button';

export const metadata = { title: 'Page not found · Dyaus RangeSure' };

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-start justify-center gap-4 px-6">
      <h1 className="font-display text-[34px] leading-tight">This page doesn&apos;t exist</h1>
      <p className="text-sm leading-relaxed text-muted-foreground">The address may be mistyped, or the page has moved.</p>
      <Button asChild>
        <Link href="/">Plan a trip</Link>
      </Button>
    </main>
  );
}
