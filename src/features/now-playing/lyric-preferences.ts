import { useSyncExternalStore } from "react";

const key = "music.lyrics";

const defaults = {
  words: true,
  translation: true,
  romanization: true,
  romanizeWords: true,
  follow: true,
  snap: false,
  source: "auto",
  ttmlUrl: "https://amlldb.bikonoo.com/ncm-lyrics/%s.ttml",
  layout: "animated",
  adaptive: true,
  size: 46,
  translationSize: 22,
  romanizationSize: 18,
  weight: 700,
  font: "",
  align: "left",
  anchor: 25,
  padding: 12,
  lineSpacing: 12,
  spring: true,
  animation: "slide",
  blur: false,
  blend: "normal",
  swap: false,
  punctuation: false,
  traditional: "original",
  keywords: "",
  regex: "",
  filterOfficial: true,
  filterTtml: true,
  offsets: {} as Record<string, number>,
};
export type LyricPreferences = typeof defaults;

let state = read();
const listeners = new Set<() => void>();

function read(): LyricPreferences {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(key) ?? "{}") };
  } catch {
    return defaults;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function publish() {
  listeners.forEach((listener) => listener());
}

export function useLyricPreferences() {
  return useSyncExternalStore(subscribe, () => state, () => defaults);
}

export function changeLyricPreference<K extends keyof LyricPreferences>(name: K, value: LyricPreferences[K]) {
  state = { ...state, [name]: value };
  try {
    localStorage.setItem(key, JSON.stringify(state));
  } finally {
    publish();
  }
}

export function resetLyricPreferences() {
  state = defaults;
  try {
    localStorage.removeItem(key);
  } finally {
    publish();
  }
}

export function lyricOffsetKey(track: { id: string; source?: string }) {
  return `${track.source ?? "netease"}:${track.id}`;
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key === key || event.key === null) {
      state = read();
      publish();
    }
  });
}
