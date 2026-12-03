import { create } from "zustand";
import { persist } from "zustand/middleware";
import { z } from "zod";
import { localJsonStorage, onLocalStorageChange } from "@/lib/local-storage";

const key = "music.player-appearance";
const preferencesSchema = z.object({
  flowSpeed: z.number().catch(4),
  framesPerSecond: z.number().catch(30),
  renderScale: z.number().catch(50),
  pauseWithTrack: z.boolean().catch(true),
  coverShare: z.number().catch(45),
  fullscreenGradient: z.number().catch(15),
  openAnimation: z.enum(["up", "flow", "none"]).catch("up"),
  commentDisplayMode: z.enum(["fullscreen", "left", "right"]).catch("left"),
  autoHideControls: z.boolean().catch(true),
  backgroundBeat: z.boolean().catch(false),
  showLike: z.boolean().catch(true),
  showAddToPlaylist: z.boolean().catch(true),
  showDownload: z.boolean().catch(true),
  showComments: z.boolean().catch(true),
  showPlaybackSettings: z.boolean().catch(true),
  showCopyLyrics: z.boolean().catch(true),
  showLyricOffset: z.boolean().catch(true),
  showLyricSettings: z.boolean().catch(true),
  showCommentCount: z.boolean().catch(false),
});
const defaults = preferencesSchema.parse({});

export const usePlayerAppearance = create<typeof defaults>()(persist(() => defaults, {
  name: key,
  storage: localJsonStorage(),
  merge: (saved) => preferencesSchema.safeParse(saved).data ?? defaults,
}));

export function changePlayerAppearance(patch: Partial<typeof defaults>) {
  usePlayerAppearance.setState(patch);
}

export function resetPlayerAppearance() {
  usePlayerAppearance.setState(defaults, true);
  usePlayerAppearance.persist.clearStorage();
}

onLocalStorageChange(key, usePlayerAppearance.persist.rehydrate);
