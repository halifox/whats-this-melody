"use client";

import Link from "next/link";
import { ListMusic } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { usePlayer } from "@/features/player/player-context";
import { usePreferences } from "@/features/settings/preferences";

export function QueueLink({ onNavigate }: { onNavigate?: () => void }) {
  const { queue } = usePlayer();
  const { showPlaylistCount } = usePreferences();
  return <Button variant="ghost" size="icon" className="relative" render={<Link href="/queue" data-queue-open aria-label="播放队列" title="播放队列" onClick={(event) => {
    if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && event.button === 0) onNavigate?.();
  }} />}>
    <ListMusic />
    {showPlaylistCount && queue.length > 0 && <Badge aria-hidden="true" variant="secondary" className="absolute -right-2 -top-1">{queue.length > 99 ? "99+" : queue.length}</Badge>}
  </Button>;
}
