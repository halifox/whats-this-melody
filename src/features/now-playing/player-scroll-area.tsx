import type { ReactNode } from "react";
import { ScrollArea as ScrollAreaPrimitive } from "@base-ui/react/scroll-area";
import { ScrollBar } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";

export function PlayerScrollArea({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return <ScrollAreaPrimitive.Root className={cn("relative", className)}>
    <ScrollAreaPrimitive.Viewport aria-label={label}
      className="size-full rounded-[inherit] transition-[color,box-shadow] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-1">
      {children}
    </ScrollAreaPrimitive.Viewport>
    <ScrollBar />
    <ScrollAreaPrimitive.Corner />
  </ScrollAreaPrimitive.Root>;
}
