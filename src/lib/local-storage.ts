import type { PersistStorage } from "zustand/middleware"

export function readLocalJson(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null")
  } catch {
    return null
  }
}

// Keep the bare JSON format used by existing browser data.
export function localJsonStorage<T>(): PersistStorage<T> {
  return {
    getItem(name) {
      const state = readLocalJson(name)
      return state === null ? null : { state: state as T }
    },
    setItem(name, { state }) {
      try {
        localStorage.setItem(name, JSON.stringify(state))
      } catch {
        // Updates remain available in memory when storage is blocked or full.
      }
    },
    removeItem(name) {
      try {
        localStorage.removeItem(name)
      } catch {
        // The reset still takes effect in memory.
      }
    },
  }
}

export function onLocalStorageChange(key: string, rehydrate: () => void) {
  if (typeof window === "undefined") return
  window.addEventListener("storage", (event) => {
    if (event.key === key || event.key === null) rehydrate()
  })
}
