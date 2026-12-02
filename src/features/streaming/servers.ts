import { useSyncExternalStore } from "react"
import type { PlayerTrack } from "@/features/player/engine/player"
import { createStreamingProvider, normalizeServerUrl } from "./providers"
import type { ArtworkReference, ServerConfig, ServerType, StreamingTrack } from "./providers"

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

export function subscribeToStreamingServers(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function useStreamingServers() {
  return useSyncExternalStore(subscribeToStreamingServers, () => state, () => defaults)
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

function streamingTrack(track: PlayerTrack | undefined) {
  if (track?.source !== "streaming") return undefined
  let identity: unknown
  try {
    identity = JSON.parse(track.id)
  } catch {
    return undefined
  }
  if (!Array.isArray(identity) || typeof identity[0] !== "string" || typeof identity[1] !== "string") return undefined
  const [serverId, itemId] = identity as [string, string]
  const server = state.servers.find(({ id }) => id === serverId)
  return server ? { server, itemId } : undefined
}

export function isStreamingTrackAvailable(track: PlayerTrack) {
  return track.source !== "streaming" || Boolean(streamingTrack(track))
}

export function resolveStreamingUrl(track: PlayerTrack): string | undefined {
  const streaming = streamingTrack(track)
  return streaming ? createStreamingProvider(streaming.server).playbackUrl(streaming.itemId) : undefined
}

const artworkCache = new WeakMap<ServerConfig, WeakMap<ArtworkReference, string>>()

export function resolveStreamingCollectionArtwork(serverId: string, artwork?: ArtworkReference): string | undefined {
  const server = state.servers.find(({ id }) => id === serverId)
  if (!server || !artwork) return undefined
  let serverArtwork = artworkCache.get(server)
  if (!serverArtwork) {
    serverArtwork = new WeakMap()
    artworkCache.set(server, serverArtwork)
  }
  const cached = serverArtwork.get(artwork)
  if (cached) return cached
  const url = createStreamingProvider(server).artworkUrl(artwork)
  if (url) serverArtwork.set(artwork, url)
  return url
}

export function resolveStreamingArtwork(track?: PlayerTrack): string | undefined {
  const streaming = streamingTrack(track)
  return streaming ? resolveStreamingCollectionArtwork(streaming.server.id, (track as StreamingTrack).streamingArtwork) : undefined
}

export async function loadStreamingLyrics(track: PlayerTrack, signal?: AbortSignal): Promise<string | undefined> {
  try {
    const streaming = streamingTrack(track)
    return streaming ? await createStreamingProvider(streaming.server).lyrics(streaming.itemId, track, signal) : undefined
  } catch (error) {
    if (signal?.aborted) throw error
    return undefined
  }
}
