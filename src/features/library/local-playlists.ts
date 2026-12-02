import { useStore } from "zustand"
import { createStore } from "zustand/vanilla"
import { z } from "zod"
import { onLocalStorageChange, readLocalJson } from "@/lib/local-storage"
import { playerTrackSchema, type PlayerTrack } from "@/features/player/engine/player-track"

const storageKey = "music.playlists.local"
const empty: readonly LocalPlaylist[] = []

const localPlaylistSchema = z.looseObject({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  tracks: z.array(playerTrackSchema.nullable().catch(null)).catch([]).transform((tracks) =>
    tracks.filter((track) => track !== null)),
  createdAt: z.number(),
  updatedAt: z.number(),
})

export type LocalPlaylist = z.infer<typeof localPlaylistSchema>

function readLocalPlaylists(): readonly LocalPlaylist[] {
  const saved = z.array(z.unknown()).safeParse(readLocalJson(storageKey))
  return saved.success ? saved.data.flatMap((entry) => {
    const result = localPlaylistSchema.safeParse(entry)
    return result.success ? [result.data] : []
  }) : empty
}

const store = createStore(() => empty)
store.setState(readLocalPlaylists(), true)

onLocalStorageChange(storageKey, () => store.setState(readLocalPlaylists(), true))

export const getLocalPlaylists = store.getState

function commit(playlists: readonly LocalPlaylist[]) {
  localStorage.setItem(storageKey, JSON.stringify(playlists))
  store.setState(playlists, true)
}

export function useLocalPlaylists() {
  return useStore(store)
}

export function saveLocalPlaylist({ id, name, description }: { id?: string; name: string; description: string }) {
  const entries = readLocalPlaylists()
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
  commit(readLocalPlaylists().filter((playlist) => playlist.id !== id))
}

export function replaceLocalPlaylistTracks(id: string, tracks: readonly PlayerTrack[]) {
  const entries = readLocalPlaylists()
  if (!entries.some((entry) => entry.id === id)) throw new Error("找不到该本地歌单")
  commit(entries.map((entry) => entry.id === id ? { ...entry, tracks: [...tracks], updatedAt: Date.now() } : entry))
}
