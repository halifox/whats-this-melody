import { useRef, type ReactNode } from "react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { DialogOverlay, DialogPortal } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { usePlayerAppearance } from "./player-appearance-preferences";

export function PlayerDialogContent({ children }: { children: ReactNode }) {
  const surface = useRef<HTMLDivElement>(null);
  const animation = usePlayerAppearance((preferences) => preferences.openAnimation);
  return <DialogPortal>
    <DialogOverlay />
    <DialogPrimitive.Popup ref={surface} initialFocus={(interaction) => interaction === "keyboard" ? true : surface.current} data-player-surface data-slot="player-dialog-content" data-player-animation={animation}
      className="fixed inset-0 z-50 h-dvh overflow-y-auto bg-background text-foreground outline-none">
      <div className={cn("flex min-h-full flex-col [&>*]:flex-1",
        animation === "up" && "motion-safe:animate-in motion-safe:slide-in-from-bottom-1/2 motion-safe:fade-in-0 motion-safe:duration-250",
        animation === "flow" && "motion-safe:animate-in motion-safe:zoom-in-95 motion-safe:fade-in-0 motion-safe:duration-350")}>
        {children}
      </div>
    </DialogPrimitive.Popup>
  </DialogPortal>;
}
