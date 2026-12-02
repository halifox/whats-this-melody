import { md5 } from "js-md5"
import { externalHttp, okStatus } from "@/lib/browser-http"
import type { PlayerTrack } from "@/features/player/engine/player"

export type ServerType = "navidrome" | "subsonic" | "opensubsonic" | "jellyfin" | "emby"

export interface ServerConfig {
  id: string
  name: string
  type: ServerType
  url: string
  username: string
  password: string
  accessToken?: string
  userId?: string
  version?: string
}

export interface ArtworkReference {
  id: string
  tag?: string
}

export interface StreamingTrack extends Omit<PlayerTrack, "url" | "cover"> {
  source: "streaming"
  streamingArtwork?: ArtworkReference
}

interface Collection {
  id: string
  name: string
  description?: string
  artwork?: ArtworkReference
  count?: number
}

interface PageOptions {
  offset: number
  limit: number
  signal?: AbortSignal
}

interface TrackPage {
  tracks: StreamingTrack[]
  nextOffset?: number
}

interface StreamingProvider {
  connect(): Promise<Pick<ServerConfig, "version" | "accessToken" | "userId">>
  songs(options: PageOptions): Promise<TrackPage>
  playbackUrl(id: string): string
  artworkUrl(artwork: ArtworkReference): string | undefined
  playlists(signal?: AbortSignal): Promise<Collection[]>
  playlistTracks(id: string, signal?: AbortSignal): Promise<StreamingTrack[]>
  lyrics(id: string, track: PlayerTrack, signal?: AbortSignal): Promise<string | undefined>
}

interface SubsonicSong {
  id: string
  title: string
  artist?: string
  artistId?: string
  album?: string
  albumId?: string
  duration?: number
  coverArt?: string
}

interface SubsonicPlaylist {
  id: string
  name: string
  comment?: string
  songCount?: number
  coverArt?: string
}

interface MediaItem {
  Id: string
  Name: string
  Type?: string
  ArtistItems?: { Id: string; Name: string }[]
  Artists?: string[]
  Album?: string
  AlbumId?: string
  RunTimeTicks?: number
  ImageTags?: { Primary?: string }
  AlbumPrimaryImageTag?: string
  ChildCount?: number
  Overview?: string
}

export function normalizeServerUrl(value: string): string {
  const address = URL.parse(value.trim())
  if (!address || !["https:", "http:"].includes(address.protocol) ||
      address.search || address.hash || address.username || address.password) {
    throw new Error("请输入完整的 HTTP 或 HTTPS 服务器地址")
  }
  return address.href.replace(/\/+$/, "")
}

function trackIdentity(config: ServerConfig, id: string) {
  return JSON.stringify([config.id, id])
}

function timestamp(milliseconds: number) {
  const minutes = Math.floor(milliseconds / 60_000)
  const seconds = Math.floor(milliseconds / 1_000) % 60
  const fraction = Math.floor(milliseconds / 10) % 100
  return `[${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${String(fraction).padStart(2, "0")}]`
}

interface JsonRequestOptions {
  signal?: AbortSignal
  method?: "POST"
  data?: string
  headers?: Record<string, string>
}

async function json<T>(url: URL, options?: JsonRequestOptions): Promise<T> {
  const response = await externalHttp(url, {
    ...options,
    credentials: "same-origin",
    fetchOptions: { referrerPolicy: "no-referrer" },
  }).catch((error: unknown) => {
    if (options?.signal?.aborted) throw error
    throw new Error("无法连接到服务器，请检查地址、HTTPS 和跨域访问设置", { cause: error })
  })
  if (!okStatus(response.status)) {
    if (response.status === 401 || response.status === 403) throw new Error("服务器拒绝访问，请检查账号和密码")
    throw new Error(`服务器返回 HTTP ${response.status}`)
  }
  return JSON.parse(response.data) as T
}

function subsonic(config: ServerConfig, base: string): StreamingProvider {
  function address(endpoint: string, params?: Record<string, string>): URL {
    const salt = Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => byte.toString(16).padStart(2, "0")).join("")
    const url = new URL(`${base}/rest/${endpoint}`)
    url.search = new URLSearchParams({
      u: config.username, t: md5(config.password + salt), s: salt, v: "1.16.1", c: "MusicWeb", f: "json", ...params,
    }).toString()
    return url
  }

  async function request<T>(endpoint: string, params?: Record<string, string>, signal?: AbortSignal): Promise<T> {
    const result = await json<{ "subsonic-response"?: T & {
      status: string
      error?: { message?: string }
    } }>(address(endpoint, params), { signal })
    const envelope = result["subsonic-response"]
    if (!envelope) throw new Error("服务器未返回 Subsonic 响应")
    if (envelope.status !== "ok") throw new Error(envelope.error?.message || "Subsonic 请求失败")
    return envelope
  }

  function artworkUrl({ id }: ArtworkReference) {
    return address("getCoverArt", { id, size: "512" }).href
  }

  function playbackUrl(id: string) {
    return address("stream", { id }).href
  }

  function toTrack(song: SubsonicSong): StreamingTrack {
    return {
      id: trackIdentity(config, song.id), source: "streaming",
      title: song.title, artists: song.artist ? [{ id: song.artistId, name: song.artist }] : [],
      album: song.album ? { id: song.albumId, name: song.album } : undefined,
      duration: song.duration, streamingArtwork: song.coverArt ? { id: song.coverArt } : undefined,
    }
  }

  return {
    playbackUrl,
    artworkUrl,
    async connect() {
      const result = await request<{ version: string; serverVersion?: string }>("ping")
      return { version: result.serverVersion ?? result.version }
    },
    async songs({ offset, limit, signal }) {
      const result = await request<{ searchResult3?: { song?: SubsonicSong[] } }>("search3", {
        query: "", songOffset: String(offset), songCount: String(limit), artistCount: "0", albumCount: "0",
      }, signal)
      const tracks = (result.searchResult3?.song ?? []).map(toTrack)
      return { tracks, nextOffset: tracks.length === limit ? offset + tracks.length : undefined }
    },
    async playlists(signal) {
      const result = await request<{ playlists?: { playlist?: SubsonicPlaylist[] } }>("getPlaylists", undefined, signal)
      return (result.playlists?.playlist ?? []).map((list) => ({
        id: list.id, name: list.name, artwork: list.coverArt ? { id: list.coverArt } : undefined, description: list.comment, count: list.songCount,
      }))
    },
    async playlistTracks(id, signal) {
      const result = await request<{ playlist: { entry?: SubsonicSong[] } }>("getPlaylist", { id }, signal)
      return (result.playlist.entry ?? []).map(toTrack)
    },
    async lyrics(id, track, signal) {
      try {
        const result = await request<{ lyricsList?: {
          structuredLyrics?: { synced?: boolean; line: { start?: number; value: string }[] }[]
        } }>("getLyricsBySongId", { id }, signal)
        const candidates = result.lyricsList?.structuredLyrics ?? []
        const lyric = candidates.find((entry) => entry.synced && entry.line?.length)
          ?? candidates.find((entry) => entry.line?.length)
        if (lyric) {
          return lyric.line.map(({ start, value }) =>
            lyric.synced && start !== undefined ? timestamp(start) + value : value).join("\n")
        }
      } catch (error) {
        if (signal?.aborted) throw error
      }
      const result = await request<{ lyrics?: { content?: string }; lyricsList?: { lyrics?: { content?: string }[] } }>(
        "getLyrics", { artist: track.artists[0]?.name ?? "", title: track.title }, signal,
      )
      return result.lyrics?.content ?? result.lyricsList?.lyrics?.[0]?.content
    },
  }
}

function mediaServer(config: ServerConfig, base: string): StreamingProvider {
  function address(path: string, params?: Record<string, string>) {
    const url = new URL(`${base}/${path}`)
    if (params) url.search = new URLSearchParams(params).toString()
    return url
  }

  function request<T>(path: string, params?: Record<string, string>, options?: JsonRequestOptions) {
    const scheme = config.type === "emby" ? "Emby" : "MediaBrowser"
    const auth = `${scheme} Client="Music Web", Device="Browser", DeviceId="music-web", Version="1.0"`
    const headers: Record<string, string> = {
      "X-Emby-Authorization": config.accessToken ? `${auth}, Token="${config.accessToken}"` : auth,
    }
    if (options?.data) headers["Content-Type"] = "application/json"
    return json<T>(address(path, params), { ...options, headers })
  }

  function userItems() {
    if (!config.userId) throw new Error("请先登录服务器")
    return `Users/${encodeURIComponent(config.userId)}/Items`
  }

  function artworkUrl({ id, tag }: ArtworkReference) {
    return tag ? address(`Items/${encodeURIComponent(id)}/Images/Primary`, {
      tag, maxHeight: "512", api_key: config.accessToken ?? "",
    }).href : undefined
  }

  function playbackUrl(id: string) {
    const params: Record<string, string> = {
      UserId: config.userId ?? "", DeviceId: "music-web", api_key: config.accessToken ?? "",
      Container: "mp3,aac,m4a,flac,wav,ogg,webm", TranscodingContainer: "mp3",
      AudioCodec: "mp3", AudioBitRate: "320000", MaxStreamingBitrate: "140000000",
      EnableRedirection: "true", EnableRemoteMedia: "true",
    }
    if (config.type === "emby") {
      params.PlaySessionId = Array.from(crypto.getRandomValues(new Uint32Array(4)), (value) => value.toString(16).padStart(8, "0")).join("")
    } else {
      params.TranscodingProtocol = "http"
    }
    return address(`Audio/${encodeURIComponent(id)}/universal`, params).href
  }

  function toTrack(item: MediaItem): StreamingTrack {
    const artwork = item.ImageTags?.Primary
      ? { id: item.Id, tag: item.ImageTags.Primary }
      : item.AlbumId && item.AlbumPrimaryImageTag
        ? { id: item.AlbumId, tag: item.AlbumPrimaryImageTag }
        : undefined
    return {
      id: trackIdentity(config, item.Id), source: "streaming", title: item.Name,
      artists: item.ArtistItems?.length
        ? item.ArtistItems.map((artist) => ({ id: artist.Id, name: artist.Name }))
        : (item.Artists ?? []).map((name) => ({ name })),
      album: item.Album ? { id: item.AlbumId, name: item.Album } : undefined,
      streamingArtwork: artwork,
      duration: item.RunTimeTicks === undefined ? undefined : item.RunTimeTicks / 10_000_000,
    }
  }

  return {
    playbackUrl,
    artworkUrl,
    async connect() {
      const result = await request<{ AccessToken?: string; User?: { Id: string } }>("Users/AuthenticateByName", undefined, {
        method: "POST", data: JSON.stringify({ Username: config.username, Pw: config.password }),
      })
      if (!result.AccessToken || !result.User?.Id) throw new Error("服务器未返回有效的登录凭据")
      const info = await request<{ Version?: string }>("System/Info/Public")
      return { accessToken: result.AccessToken, userId: result.User.Id, version: info.Version }
    },
    async songs({ offset, limit, signal }) {
      const result = await request<{ Items?: MediaItem[]; TotalRecordCount?: number }>(userItems(), {
        UserId: config.userId ?? "", IncludeItemTypes: "Audio", Recursive: "true", SortBy: "DateCreated",
        SortOrder: "Descending", StartIndex: String(offset), Limit: String(limit),
      }, { signal })
      const tracks = (result.Items ?? []).map(toTrack)
      const end = offset + tracks.length
      const hasMore = result.TotalRecordCount === undefined ? tracks.length === limit : end < result.TotalRecordCount
      return { tracks, nextOffset: tracks.length && hasMore ? end : undefined }
    },
    async playlists(signal) {
      const result = await request<{ Items?: MediaItem[] }>(userItems(), {
        UserId: config.userId ?? "", IncludeItemTypes: "Playlist", Recursive: "true", SortBy: "SortName",
        Fields: "Overview,ChildCount",
      }, { signal })
      return (result.Items ?? []).filter((item) => !item.Type || item.Type === "Playlist").map((item) => ({
        id: item.Id, name: item.Name, description: item.Overview, count: item.ChildCount,
        artwork: item.ImageTags?.Primary ? { id: item.Id, tag: item.ImageTags.Primary } : undefined,
      }))
    },
    async playlistTracks(id, signal) {
      const result = await request<{ Items?: MediaItem[] }>(
        `Playlists/${encodeURIComponent(id)}/Items`, { UserId: config.userId ?? "" }, { signal },
      )
      return (result.Items ?? []).filter((item) => !item.Type || item.Type === "Audio").map(toTrack)
    },
    async lyrics(id, _track, signal) {
      const result = await request<{ Lyrics?: { Text: string; Start?: number }[] }>(
        `Audio/${encodeURIComponent(id)}/Lyrics`, undefined, { signal },
      )
      return result.Lyrics?.map(({ Text, Start }) =>
        Start === undefined ? Text : timestamp(Start / 10_000) + Text).join("\n")
    },
  }
}

export function createStreamingProvider(config: ServerConfig): StreamingProvider {
  let base = normalizeServerUrl(config.url)
  if (config.type === "emby" && !/\/emby$/i.test(new URL(base).pathname)) base += "/emby"
  return config.type === "jellyfin" || config.type === "emby"
    ? mediaServer(config, base)
    : subsonic(config, base)
}
