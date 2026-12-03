"use client";

import { lazy, Suspense } from "react";
import { ListMusic, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useIsMobile } from "@/hooks/use-mobile";
import { Separator } from "@/components/ui/separator";
import { usePlayer } from "@/features/player/player-context";
import { usePreferences } from "@/features/settings/preferences";

const QueuePage = lazy(() => import("./queue-page").then(({ QueuePage }) => ({ default: QueuePage })));

export function QueueLink() {
  const { queue } = usePlayer();
  const isMobile = useIsMobile();
  const { showPlaylistCount } = usePreferences();
  return <Sheet>
    <SheetTrigger data-queue-open aria-label="播放队列" title="播放队列" render={<Button variant="ghost" size="icon" className="relative" />}>
      <ListMusic />
      {showPlaylistCount && queue.length > 0 && <Badge aria-hidden="true" variant="secondary" className="pointer-events-none absolute -top-1.5 -right-1.5 h-4 min-w-4 px-0.5 text-[10px]">{queue.length > 99 ? "99+" : queue.length}</Badge>}
    </SheetTrigger>
    <SheetContent side={isMobile ? "bottom" : "right"} showCloseButton={false}
      className="gap-0 data-[side=bottom]:h-[min(82dvh,42rem)] data-[side=bottom]:rounded-t-2xl data-[side=bottom]:pb-[env(safe-area-inset-bottom)] data-[side=right]:w-full data-[side=right]:max-w-lg">
      <SheetHeader className="flex-row items-center justify-between gap-2 py-3">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
          <SheetTitle>播放队列</SheetTitle>
          <span className="text-sm text-muted-foreground">{queue.length} 首歌曲</span>
        </div>
        <SheetClose render={<Button variant="ghost" size="icon-sm" />} aria-label="关闭播放队列"><X /></SheetClose>
      </SheetHeader>
      <Separator />
      <Suspense fallback={<Skeleton role="status" aria-label="正在加载播放队列" className="mx-4 h-20" />}>
        <QueuePage inSheet />
      </Suspense>
    </SheetContent>
  </Sheet>;
}
