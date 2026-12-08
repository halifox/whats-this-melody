"use client";

import { ListMusic } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { usePlayer } from "@/features/player/player-context";
import { usePreferences } from "@/features/settings/preferences";
import { queueHref } from "@/lib/music-platform";

export function QueueLink({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { queue } = usePlayer();
  const { showPlaylistCount } = usePreferences();
  const href = queueHref(pathname);
  const count = queue.length;
  return <Link href={href} onNavigate={onNavigate} data-queue-open aria-label="播放队列" title="播放队列" aria-current={pathname === href ? "page" : undefined}
    className={buttonVariants({ variant: "ghost", size: "icon", className: "relative" })}>
    <ListMusic />
    {showPlaylistCount && count > 0 && <Badge aria-hidden="true" variant="secondary" className="pointer-events-none absolute -top-1.5 -right-1.5 h-4 min-w-4 px-0.5 text-[10px]">{count > 99 ? "99+" : count}</Badge>}
  </Link>;
}
