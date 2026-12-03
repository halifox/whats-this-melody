import type { PlayerTrack } from "@/features/player/engine/player";

// Presentation-only instance identity keeps focus through moves without changing saved playback data.
const instances = new WeakMap<PlayerTrack, number>();
let nextInstance = 0;

export function trackRowKeys(tracks: readonly PlayerTrack[]) {
  const occurrences = new Map<number, number>();
  return tracks.map((track) => {
    let instance = instances.get(track);
    if (instance === undefined) {
      instance = nextInstance++;
      instances.set(track, instance);
    }
    const occurrence = occurrences.get(instance) ?? 0;
    occurrences.set(instance, occurrence + 1);
    return `${instance}:${occurrence}`;
  });
}
