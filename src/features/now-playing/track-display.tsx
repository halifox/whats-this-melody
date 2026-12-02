import { resolveStreamingArtwork } from "@/features/streaming/servers";
import { Music2 } from "lucide-react";
import type { PlayerTrack } from "@/features/player/engine/player";

export function Artwork({ track, className = "" }: { track?: PlayerTrack; className?: string }) {
  const cover = track?.source === "streaming" ? resolveStreamingArtwork(track) : track?.cover;
  return (
    <div className={`relative grid aspect-square shrink-0 place-items-center overflow-hidden rounded-lg bg-muted text-muted-foreground ${className}`}>
      <Music2 aria-hidden="true" className="size-1/3" />
      {cover && <img className="absolute inset-0 size-full object-cover" src={cover} alt="" referrerPolicy="no-referrer" onError={(event) => { event.currentTarget.hidden = true; }} key={cover} />}
    </div>
  );
}

