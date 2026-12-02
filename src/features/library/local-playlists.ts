import { useSyncExternalStore } from "react"
import type { PlayerTrack } from "@/features/player/engine/player"

const storageKey = "music.playlists.local"
const listeners = new Set<() => void>()
const empty: readonly LocalPlaylist[] = []
let lastValue: string | null = null
let lastPlaylists = empty

export interface LocalPlaylist {
  id: string
  name: string
  description: string
  tracks: PlayerTrack[]
  createdAt: number
  updatedAt: number
}

export function getLocalPlaylists(): readonly LocalPlaylist[] {
  try {
    const stored = globalThis.localStorage.getItem(storageKey)
    if (stored !== lastValue) {
      const parsed: unknown = stored == null ? empty : JSON.parse(stored)
      lastPlaylists = Array.isArray(parsed) ? parsed as LocalPlaylist[] : empty
      lastValue = stored
    }
    return lastPlaylists
  } catch {
    return empty
  }
}

function commit(playlists: readonly LocalPlaylist[]) {
  globalThis.localStorage.setItem(storageKey, JSON.stringify(playlists))
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  function onStorage(event: StorageEvent) {
    if (event.key === storageKey || event.key === null) listener()
  }
  listeners.add(listener)
  window.addEventListener("storage", onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener("storage", onStorage)
  }
}

export function useLocalPlaylists() {
  return useSyncExternalStore(subscribe, getLocalPlaylists, () => empty)
}

export function saveLocalPlaylist({ id, name, description }: { id?: string; name: string; description: string }) {
  const entries = getLocalPlaylists()
  const previous = entries.find((item) => item.id === id)
  const now = Date.now()
  if (id && !previous) throw new Error("找不到该本地歌单")
  if (!name.trim()) throw new Error("请输入歌单名称")
  const prefix = String(now)
  const nextSuffix = entries.filter((item) => item.id.startsWith(prefix))
    .reduce((largest, item) => Math.max(largest, Number(item.id.slice(prefix.length))), -1) + 1
  const playlist = {
    id: previous?.id ?? prefix + String(nextSuffix).padStart(3, "0"),
    name: name.trim(),
    description: description.trim(),
    tracks: previous?.tracks ?? [],
    createdAt: previous?.createdAt ?? now,
    updatedAt: now,
  }
  commit(previous ? entries.map((entry) => entry.id === id ? playlist : entry) : [...entries, playlist])
  return playlist
}

export function removeLocalPlaylist(id: string) {
  commit(getLocalPlaylists().filter((playlist) => playlist.id !== id))
}

export function replaceLocalPlaylistTracks(id: string, tracks: readonly PlayerTrack[]) {
  const entries = getLocalPlaylists()
  if (!entries.some((entry) => entry.id === id)) throw new Error("找不到该本地歌单")
  commit(entries.map((entry) => entry.id === id ? { ...entry, tracks: [...tracks], updatedAt: Date.now() } : entry))
}
