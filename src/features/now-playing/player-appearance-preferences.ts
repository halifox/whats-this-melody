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
