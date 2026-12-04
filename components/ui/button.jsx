'use client';
import { Slot } from '@radix-ui/react-slot';
import { cva } from 'class-variance-authority';
import { cn } from '@/lib/utils';

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium tracking-[-0.005em] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:ring-offset-1 active:translate-y-px disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          'bg-gradient-to-b from-[#ecd9a6] via-[#d6b670] to-[#b8904a] text-primary-foreground font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.55),inset_0_-1px_0_rgba(0,0,0,0.2),0_0_0_1px_rgba(214,182,112,0.35),0_10px_26px_-10px_rgba(214,182,112,0.6)] hover:brightness-[1.06] active:translate-y-px',
        secondary:
          'bg-surface text-foreground border border-border hover:border-[#3a3b41] hover:bg-surface-raised',
        outline: 'border border-border bg-transparent text-foreground hover:bg-surface hover:border-[#3a3b41]',
        ghost: 'bg-transparent text-foreground hover:bg-surface',
        destructive: 'bg-danger text-danger-foreground hover:bg-danger/90',
      },
      size: {
        default: 'h-10 px-4 py-2',
        sm: 'h-8 px-3 text-[12.5px]',
        lg: 'h-11 px-6 text-[14.5px]',
        icon: 'h-10 w-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

export function Button({ className, variant, size, asChild = false, ...props }) {
  const Comp = asChild ? Slot : 'button';
  return <Comp className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
