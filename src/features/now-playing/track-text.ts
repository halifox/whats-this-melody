import type { PlayerTrack } from "@/features/player/engine/player";

export function formatTime(time: number) {
  const seconds = Math.floor(Math.max(0, Number.isFinite(time) ? time : 0));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function artistNames(track?: PlayerTrack) {
  return track?.artists.map(({ name }) => name.trim()).filter(Boolean).join(" / ") || "未知歌手";
}
