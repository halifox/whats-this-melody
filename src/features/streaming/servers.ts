import { useSyncExternalStore } from "react"
import type { PlayerTrack } from "@/features/player/engine/player"
import { createStreamingProvider, normalizeServerUrl } from "./providers"
import type { ServerConfig, ServerType } from "./providers"

type SavedServer = ServerConfig & { revision?: string }
export type ServerDraft = Pick<ServerConfig, "type" | "name" | "url" | "username" | "password">

interface ServerState {
  servers: SavedServer[]
  activeServerId: string | null
  enabled: boolean
}

const storageKey = "music-web.streaming.v1"
const defaults: ServerState = { servers: [], activeServerId: null, enabled: false }
const listeners = new Set<() => void>()

function readServers(): ServerState {
  try {
    const saved = localStorage.getItem(storageKey)
    return saved ? { ...defaults, ...JSON.parse(saved) } : defaults
  } catch {
    return defaults
  }
}

let state = readServers()

function notify() {
  listeners.forEach((listener) => listener())
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (event.key !== storageKey && event.key !== null) return
    state = readServers()
    notify()
  })
}

function persist(next: ServerState) {
  localStorage.setItem(storageKey, JSON.stringify(next))
  state = next
  notify()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function useStreamingServers() {
  return useSyncExternalStore(subscribe, () => state, () => defaults)
}

export function useStreamingEnabled() {
  return useStreamingServers().enabled
}

export const serverLabels = {
  navidrome: "Navidrome", jellyfin: "Jellyfin", emby: "Emby", subsonic: "Subsonic", opensubsonic: "OpenSubsonic",
} satisfies Record<ServerType, string>

export function setStreamingEnabled(enabled: boolean) {
  persist({ ...state, enabled })
}

export function disconnectServer() {
  persist({ ...state, activeServerId: null })
}

function replaceServer(server: SavedServer, select: boolean) {
  const exists = state.servers.some(({ id }) => id === server.id)
  const servers = exists ? state.servers.map((item) => item.id === server.id ? server : item) : [...state.servers, server]
  persist({ ...state, servers, activeServerId: select ? server.id : state.activeServerId })
}

export async function connectServer(server: SavedServer) {
  const session = await createStreamingProvider({ ...server, accessToken: undefined }).connect()
  if (!state.servers.includes(server)) throw new Error("服务器配置已变化，请重试")
  replaceServer({ ...server, ...session, revision: newRevision() }, true)
}

export async function saveServer(draft: ServerDraft, server: SavedServer | undefined, select: boolean) {
  const updated: SavedServer = {
    ...draft,
    id: server?.id ?? newRevision(),
    name: draft.name.trim(),
    url: normalizeServerUrl(draft.url),
    username: draft.username.trim(),
  }
  if (!updated.name || !updated.username) throw new Error("请输入服务器名称和用户名")
  const session = await createStreamingProvider(updated).connect()
  if (server && !state.servers.includes(server)) throw new Error("服务器配置已变化，请重试")
  replaceServer({ ...updated, ...session, revision: newRevision() }, select)
}

function newRevision() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), (value) => value.toString(16).padStart(8, "0")).join("")
}

export function removeServer(id: string) {
  persist({
    ...state,
    servers: state.servers.filter((server) => server.id !== id),
    activeServerId: state.activeServerId === id ? null : state.activeServerId,
  })
}

function streamingTrack(track: PlayerTrack) {
  if (track.source !== "streaming") return undefined
  let serverId: string, itemId: string
  try {
    [serverId, itemId] = JSON.parse(track.id) as [string, string]
  } catch {
    return undefined
  }
  const server = state.servers.find(({ id }) => id === serverId)
  if (server && typeof itemId === "string") return { provider: createStreamingProvider(server), itemId }
}

export function resolveStreamingUrl(track: PlayerTrack): string | undefined {
  if (track.source !== "streaming") return undefined
  const streaming = streamingTrack(track)
  return streaming ? streaming.provider.playbackUrl(streaming.itemId) : track.url
}

export async function loadStreamingLyrics(track: PlayerTrack, signal?: AbortSignal): Promise<string | undefined> {
  try {
    const streaming = streamingTrack(track)
    return await streaming?.provider.lyrics(streaming.itemId, track, signal)
  } catch (error) {
    if (signal?.aborted) throw error
    return undefined
  }
}
