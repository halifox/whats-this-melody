import { lazy, Suspense, type ReactNode } from "react";
import { resolveStreamingArtwork } from "@/features/streaming/servers";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { Music2 } from "lucide-react";
import type { PlayerTrack } from "@/features/player/engine/player";
import { Item, ItemActions, ItemContent } from "@/components/ui/item";
import { artistNames } from "./track-text";

const CoverMotion = lazy(() => import("@/features/cover-motion").then((module) => ({ default: module.CoverMotion })));

export function Artwork({ track, className = "", motion = false }: { track?: PlayerTrack; className?: string; motion?: boolean }) {
  const cover = track?.source === "streaming" ? resolveStreamingArtwork(track) : track?.cover;
  return (
    <Avatar className={cn("aspect-square overflow-hidden rounded-md", className)}>
      <AvatarImage className="absolute inset-0" src={cover} alt="" referrerPolicy="no-referrer" />
      <AvatarFallback className="absolute inset-0"><Music2 aria-hidden="true" /></AvatarFallback>
      {motion && <Suspense fallback={null}><CoverMotion track={track} enabled /></Suspense>}
    </Avatar>
  );
}

type TrackPlaybackProps = {
  track: PlayerTrack;
  current?: boolean;
  onPlay: () => void;
};

export function TrackPlaybackButton({ track, current, onPlay }: TrackPlaybackProps) {
  const artist = artistNames(track);
  return (
    <button type="button" className="flex min-w-0 items-center gap-2 text-left text-base font-normal"
      aria-label={`${track.title} ${artist}`} aria-current={current ? "true" : undefined} onClick={onPlay}>
      <Artwork track={track} className="size-9 sm:size-10" />
      <span className="grid min-w-0 gap-0.5">
        <span className="truncate">{track.title}</span>
        <span className="truncate text-xs text-muted-foreground">{artist}</span>
      </span>
    </button>
  );
}

export function TrackListItem({ track, current, onPlay, children }: TrackPlaybackProps & { children: ReactNode }) {
  return (
    <Item role="listitem" variant={current ? "muted" : "outline"} size="sm" className="flex-nowrap gap-2">
      <ItemContent className="min-w-0">
        <TrackPlaybackButton track={track} current={current} onPlay={onPlay} />
      </ItemContent>
      <ItemActions className="shrink-0">{children}</ItemActions>
    </Item>
  );
}
