import { lazy, Suspense, type ReactNode } from "react";
import { resolveStreamingArtwork } from "@/features/streaming/servers";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { Music2 } from "lucide-react";
import type { PlayerTrack } from "@/features/player/engine/player";
import { Button } from "@/components/ui/button";
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from "@/components/ui/item";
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
    <Item role="listitem" variant={current ? "muted" : "outline"} size="xs" className="relative flex-nowrap">
      <ItemMedia variant="image"><Artwork track={track} className="size-full" /></ItemMedia>
      <ItemContent className="min-w-0">
        <ItemTitle className="max-w-full">
          <Button variant="link" size="sm" className="h-auto max-w-full justify-start p-0 after:absolute after:inset-0"
            aria-label={`${track.title} ${artist}`} aria-current={current ? "true" : undefined} onClick={onPlay}>
            <span className="truncate">{track.title}</span>
          </Button>
        </ItemTitle>
        <ItemDescription className="truncate">{artist}</ItemDescription>
      </ItemContent>
      <ItemActions className="relative shrink-0">{children}</ItemActions>
    </Item>
  );
}
