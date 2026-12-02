import { lazy, Suspense } from "react";
import { resolveStreamingArtwork } from "@/features/streaming/servers";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { Music2 } from "lucide-react";
import type { PlayerTrack } from "@/features/player/engine/player";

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
