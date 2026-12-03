import { lazy, Suspense, type ReactNode } from "react";
import { resolveStreamingArtwork } from "@/features/streaming/servers";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { Music2 } from "lucide-react";
import type { PlayerTrack } from "@/features/player/engine/player";
import { Item, ItemActions, ItemContent, ItemMedia } from "@/components/ui/item";
import { artistNames } from "./track-text";

const CoverMotion = lazy(() => import("@/features/cover-motion").then((module) => ({ default: module.CoverMotion })));

export function Artwork({ track, className = "", motion = false }: { track?: PlayerTrack; className?: string; motion?: boolean }) {
  const cover = track?.source === "streaming" ? resolveStreamingArtwork(track) : track?.cover;
  return (
    <Avatar className={cn("aspect-square overflow-hidden rounded-lg after:rounded-[inherit]", className)}>
      <AvatarImage className="absolute inset-0 rounded-[inherit]" src={cover} alt="" referrerPolicy="no-referrer" />
      <AvatarFallback className="absolute inset-0 rounded-[inherit]"><Music2 aria-hidden="true" /></AvatarFallback>
      {motion && <Suspense fallback={null}><CoverMotion track={track} enabled /></Suspense>}
    </Avatar>
  );
}

export function TrackListItem({ track, current, onPlay, children }: {
  track: PlayerTrack;
  current?: boolean;
  onPlay: () => void;
  children: ReactNode;
}) {
  const artist = artistNames(track);
  return (
    <Item role="listitem" variant={current ? "muted" : "outline"} size="sm" className="flex-nowrap gap-2">
      <ItemMedia><Artwork track={track} className="size-9 sm:size-10" /></ItemMedia>
      <ItemContent className="min-w-0">
        <button type="button" className="grid min-w-0 gap-0.5 text-left text-base font-normal"
          aria-label={`${track.title} ${artist}`} aria-current={current ? "true" : undefined} onClick={onPlay}>
          <span className="truncate">{track.title}</span>
          <span className="truncate text-xs text-muted-foreground">{artist}</span>
        </button>
      </ItemContent>
      <ItemActions className="shrink-0">{children}</ItemActions>
    </Item>
  );
}
