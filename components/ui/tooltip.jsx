'use client';
import * as TooltipPrimitive from '@radix-ui/react-tooltip';
import { cn } from '@/lib/utils';

export const TooltipProvider = TooltipPrimitive.Provider;
export const Tooltip = TooltipPrimitive.Root;
export const TooltipTrigger = TooltipPrimitive.Trigger;

export function TooltipContent({ className, sideOffset = 6, ...props }) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        sideOffset={sideOffset}
        className={cn(
          'z-50 max-w-xs rounded-md border border-border bg-background-alt px-3 py-2 text-xs leading-relaxed text-white/90 shadow-[0_12px_32px_-8px_rgba(13,18,38,0.5)]',
          className
        )}
        {...props}
      />
    </TooltipPrimitive.Portal>
  );
}
