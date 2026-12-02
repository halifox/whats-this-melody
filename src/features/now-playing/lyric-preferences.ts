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
  ttmlUrl: z.string().catch("https://amlldb.bikonoo.com/ncm-lyrics/%s.ttml"),
  layout: z.string().catch("animated"),
  adaptive: z.boolean().catch(true),
  size: z.number().catch(46),
  translationSize: z.number().catch(22),
  romanizationSize: z.number().catch(18),
  weight: z.number().catch(700),
  font: z.string().catch(""),
  align: z.string().catch("left"),
  anchor: z.number().catch(25),
  padding: z.number().catch(12),
  lineSpacing: z.number().catch(12),
  spring: z.boolean().catch(true),
  animation: z.string().catch("slide"),
  blur: z.boolean().catch(false),
  blend: z.string().catch("normal"),
  swap: z.boolean().catch(false),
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
