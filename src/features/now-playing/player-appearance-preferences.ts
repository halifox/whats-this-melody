import { useSyncExternalStore } from "react";

const key = "music.player-appearance";
const defaults = {
  flowSpeed: 4,
  framesPerSecond: 30,
  renderScale: 50,
  pauseWithTrack: true,
  coverShare: 45,
  fullscreenGradient: 15,
};

let preferences = read();
const listeners = new Set<() => void>();

function read(): typeof defaults {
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

function notify() {
  listeners.forEach((listener) => listener());
}

export function usePlayerAppearance() {
  return useSyncExternalStore(subscribe, () => preferences, () => defaults);
}

export function changePlayerAppearance(patch: Partial<typeof defaults>) {
  preferences = { ...preferences, ...patch };
  try {
    localStorage.setItem(key, JSON.stringify(preferences));
  } finally {
    notify();
  }
}

export function resetPlayerAppearance() {
  preferences = defaults;
  try {
    localStorage.removeItem(key);
  } finally {
    notify();
  }
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key === key || event.key === null) {
      preferences = read();
      notify();
    }
  });
}
