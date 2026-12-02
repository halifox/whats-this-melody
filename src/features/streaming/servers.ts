import { useStore } from "zustand"
import { createStore } from "zustand/vanilla"
import { z } from "zod"
import { onLocalStorageChange, readLocalJson } from "@/lib/local-storage"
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
const savedServerSchema = z.object({
  id: z.string(),
  name: z.string(),
  type: z.enum(["navidrome", "subsonic", "opensubsonic", "jellyfin", "emby"]),
  url: z.string(),
  username: z.string(),
  password: z.string(),
  accessToken: z.string().optional(),
  userId: z.string().optional(),
  version: z.string().optional(),
  revision: z.string().optional(),
})

const serverStateSchema = z.object({
  servers: z.array(savedServerSchema.nullable().catch(null)).catch([]).transform((servers) =>
    servers.filter((server) => server !== null)),
  activeServerId: z.string().nullable().catch(null),
  enabled: z.boolean().catch(false),
})

function readServers(): ServerState {
  const saved = serverStateSchema.safeParse(readLocalJson(storageKey))
  if (!saved.success) return defaults
  const { servers, activeServerId, enabled } = saved.data
  return { servers, enabled, activeServerId: servers.some(({ id }) => id === activeServerId) ? activeServerId : null }
}

const store = createStore(() => defaults)
store.setState(readServers(), true)

onLocalStorageChange(storageKey, () => store.setState(readServers(), true))

function persist(next: ServerState) {
  localStorage.setItem(storageKey, JSON.stringify(next))
  store.setState(next, true)
}

export const subscribeToStreamingServers = store.subscribe

export function useStreamingServers() {
  return useStore(store)
}

export function useStreamingEnabled() {
  return useStore(store, (state) => state.enabled)
}

export const serverLabels = {
  navidrome: "Navidrome", jellyfin: "Jellyfin", emby: "Emby", subsonic: "Subsonic", opensubsonic: "OpenSubsonic",
} satisfies Record<ServerType, string>

export function setStreamingEnabled(enabled: boolean) {
  persist({ ...store.getState(), enabled })
}

export function disconnectServer() {
  persist({ ...store.getState(), activeServerId: null })
}

function replaceServer(server: SavedServer, select: boolean) {
  const state = store.getState()
  const exists = state.servers.some(({ id }) => id === server.id)
  const servers = exists ? state.servers.map((item) => item.id === server.id ? server : item) : [...state.servers, server]
  persist({ ...state, servers, activeServerId: select ? server.id : state.activeServerId })
}

export async function connectServer(server: SavedServer) {
  const session = await createStreamingProvider({ ...server, accessToken: undefined }).connect()
  if (!store.getState().servers.includes(server)) throw new Error("服务器配置已变化，请重试")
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
  if (server && !store.getState().servers.includes(server)) throw new Error("服务器配置已变化，请重试")
  replaceServer({ ...updated, ...session, revision: newRevision() }, select)
}

function newRevision() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), (value) => value.toString(16).padStart(8, "0")).join("")
}

export function removeServer(id: string) {
  const state = store.getState()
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
  const server = store.getState().servers.find(({ id }) => id === serverId)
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
  const server = store.getState().servers.find(({ id }) => id === serverId)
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
