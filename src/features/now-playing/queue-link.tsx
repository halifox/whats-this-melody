"use client";

import { lazy, Suspense } from "react";
import { ListMusic, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { usePlayer } from "@/features/player/player-context";
import { usePreferences } from "@/features/settings/preferences";

const QueuePage = lazy(() => import("./queue-page").then(({ QueuePage }) => ({ default: QueuePage })));

export function QueueLink() {
  const { queue } = usePlayer();
  const { showPlaylistCount } = usePreferences();
  return <Sheet>
    <SheetTrigger data-queue-open aria-label="播放队列" title="播放队列" render={<Button variant="ghost" size="icon" className="relative" />}>
      <ListMusic />
      {showPlaylistCount && queue.length > 0 && <Badge aria-hidden="true" variant="secondary" className="absolute -right-2 -top-1">{queue.length > 99 ? "99+" : queue.length}</Badge>}
    </SheetTrigger>
    <SheetContent showCloseButton={false} className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
      <SheetHeader className="flex-row items-center justify-between gap-3">
        <SheetTitle>播放队列</SheetTitle>
        <SheetClose render={<Button variant="ghost" size="icon" />} aria-label="关闭播放队列"><X /></SheetClose>
      </SheetHeader>
      <Suspense fallback={<Skeleton role="status" aria-label="正在加载播放队列" className="mx-4 h-20" />}>
        <QueuePage inSheet />
      </Suspense>
    </SheetContent>
  </Sheet>;
}
