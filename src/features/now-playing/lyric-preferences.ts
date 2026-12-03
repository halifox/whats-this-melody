import { create } from "zustand";
import { persist } from "zustand/middleware";
import { z } from "zod";
import { localJsonStorage, onLocalStorageChange } from "@/lib/local-storage";

import { lyricFilterSchema } from "./lyric-filter-schema";

const key = "music.lyrics";

const preferencesSchema = z.object({
  words: z.boolean().catch(true),
  translation: z.boolean().catch(true),
  romanization: z.boolean().catch(true),
  romanizeWords: z.boolean().catch(true),
  follow: z.boolean().catch(true),
  source: z.string().catch("auto"),
  onlineTtml: z.boolean().catch(true),
  ttmlUrl: z.string().catch("https://amlldb.bikonoo.com/ncm-lyrics/%s.ttml"),
  layout: z.string().catch("animated"),
  adaptive: z.boolean().catch(true),
  size: z.number().catch(24),
  translationSize: z.number().catch(16),
  romanizationSize: z.number().catch(14),
  weight: z.number().catch(500),
  font: z.string().catch(""),
  align: z.string().catch("left"),
  anchor: z.number().catch(25),
  padding: z.number().catch(0),
  lineSpacing: z.number().catch(4),
  hidePlayed: z.boolean().catch(false),
  reverseDuet: z.boolean().catch(false),
  wordFadeWidth: z.number().min(0.01).max(1).catch(0.3),
  offsetStep: z.number().int().min(10).max(10000).catch(500),
  spring: z.boolean().catch(true),
  animation: z.string().catch("slide"),
  blur: z.boolean().catch(false),
  blend: z.string().catch("normal"),
  swap: z.boolean().catch(false),
  bracketStyle: z.string().catch("original"),
  customBrackets: z.string().max(5).catch(""),
  punctuation: z.boolean().catch(false),
  traditional: z.string().catch("original"),
  keywords: lyricFilterSchema.shape.keywords.catch(""),
  regex: lyricFilterSchema.shape.regex.catch(""),
  filterOfficial: lyricFilterSchema.shape.filterOfficial.catch(true),
  filterTtml: lyricFilterSchema.shape.filterTtml.catch(true),
  offsets: z.record(z.string(), z.number()).catch({}),
});
const defaults = preferencesSchema.parse({});
export type LyricPreferences = z.infer<typeof preferencesSchema>;

export const useLyricPreferences = create<LyricPreferences>()(persist(() => defaults, {
  name: key,
  storage: localJsonStorage(),
  merge: (saved) => preferencesSchema.safeParse(saved).data ?? defaults,
}));

export function changeLyricPreference<K extends keyof LyricPreferences>(name: K, value: LyricPreferences[K]) {
  useLyricPreferences.setState({ [name]: value } as Partial<LyricPreferences>);
}

export function resetLyricPreferences() {
  useLyricPreferences.setState(defaults, true);
  useLyricPreferences.persist.clearStorage();
}

onLocalStorageChange(key, useLyricPreferences.persist.rehydrate);

export function lyricOffsetKey(track: { id: string; source?: string }) {
  return `${track.source ?? "netease"}:${track.id}`;
}
