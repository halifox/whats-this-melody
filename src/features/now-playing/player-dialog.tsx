import type { ReactNode } from "react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { DialogOverlay, DialogPortal } from "@/components/ui/dialog";

// A full-viewport presentation is a separate modal surface, not a restyled small dialog.
export function PlayerDialogContent({ children }: { children: ReactNode }) {
  return <DialogPortal>
    <DialogOverlay />
    <DialogPrimitive.Popup data-slot="player-dialog-content"
      className="fixed inset-0 z-50 h-dvh overflow-y-auto bg-background text-foreground outline-none">
      {children}
    </DialogPrimitive.Popup>
  </DialogPortal>;
}
