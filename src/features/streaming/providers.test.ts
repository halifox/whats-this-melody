/// <reference types="node" />

import { createHash } from "node:crypto"
import { afterEach, describe, expect, it, vi } from "vitest"
import { createStreamingProvider } from "./providers"

afterEach(() => vi.unstubAllGlobals())

const account = {
  id: "s1", name: "Fixture", url: "https://media.example.test/library/",
  username: "listener", password: "test-password",
}

describe("connecting to a streaming library", () => {
  it.each(["navidrome", "subsonic", "opensubsonic"] as const)("%s signs each request and exposes playable tracks", async (type) => {
    const fetcher = vi.fn<(request: Request) => Promise<Response>>()
    fetcher.mockResolvedValueOnce(Response.json({ "subsonic-response": { status: "ok", version: "1.16.1" } }))
    fetcher.mockResolvedValueOnce(Response.json({
      "subsonic-response": {
        status: "ok",
        searchResult3: { song: [{ id: "7", title: "First", artist: "Band", duration: 187, coverArt: "sub-cover", track: 7, path: "Band/First.flac", size: 4096, created: "2025-01-01T00:00:00Z" }] },
      },
    }))
    vi.stubGlobal("fetch", fetcher)
    const provider = createStreamingProvider({ ...account, type })
    expect(await provider.connect()).toMatchObject({ version: "1.16.1" })
    const page = await provider.songs({ offset: 25, limit: 10 })
    const request = new URL(fetcher.mock.calls[1][0].url)
    expect(request.pathname).toBe("/library/rest/search3")
    expect(request.searchParams.get("songOffset")).toBe("25")
    expect(request.searchParams.get("songCount")).toBe("10")
    expect(page).toMatchObject({ tracks: [{ title: "First", artists: [{ name: "Band" }], duration: 187, trackNumber: 7, fileName: "First.flac", fileSize: 4096, createTime: Date.UTC(2025, 0, 1) }] })
    expect(page.tracks[0]).not.toHaveProperty("url")
    expect(page.tracks[0]).not.toHaveProperty("cover")
    expect(page.tracks[0].streamingArtwork).toEqual({ id: "sub-cover" })
    const artwork = new URL(provider.artworkUrl(page.tracks[0].streamingArtwork!)!)
    expect(artwork.pathname).toBe("/library/rest/getCoverArt")
    expect(artwork.searchParams.get("id")).toBe("sub-cover")
    const audio = new URL(provider.playbackUrl("7"))
    expect(audio.pathname).toBe("/library/rest/stream")
    expect(audio.searchParams.get("id")).toBe("7")
    expect(audio.searchParams.get("p")).toBeNull()
    for (const url of [request, audio, artwork]) {
      const salt = url.searchParams.get("s")
      expect(salt).toBeTruthy()
      expect(url.searchParams.get("u")).toBe("listener")
      expect(url.searchParams.get("t")).toBe(createHash("md5").update(account.password + salt).digest("hex"))
    }
  })

  it("reports an unauthorized status without waiting for a stalled response body", async () => {
    const body = new ReadableStream()
    vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status: 401 })))

    await expect(createStreamingProvider({ ...account, type: "navidrome" }).connect())
      .rejects.toThrow("服务器拒绝访问，请检查账号和密码")
  })

  it.each(["jellyfin", "emby"] as const)("%s authenticates and loads playable playlist items", async (type) => {
    const fetcher = vi.fn<(request: Request) => Promise<Response>>()
    fetcher.mockResolvedValueOnce(Response.json({ AccessToken: "fixture-token", User: { Id: "listener-id" } }))
    fetcher.mockResolvedValueOnce(Response.json({ Version: "10.1.0" }))
    fetcher.mockResolvedValueOnce(Response.json({
      Items: [{ Id: "11", Name: "Second", Artists: ["Singer"], RunTimeTicks: 900000000, Type: "Audio", ImageTags: { Primary: "image-tag" },
        IndexNumber: 2, Path: "D:\\Tracks\\Second.flac", DateCreated: "2025-01-01T00:00:00Z", DateModified: "2025-01-02T00:00:00Z" }],
    }))
    const config = { ...account, type }
    const base = type === "emby" ? "/library/emby" : "/library"
    vi.stubGlobal("fetch", fetcher)
    const session = await createStreamingProvider(config).connect()
    expect(session).toEqual({ accessToken: "fixture-token", userId: "listener-id", version: "10.1.0" })
    const [authRequest] = fetcher.mock.calls[0]
    expect(new URL(authRequest.url).pathname).toBe(`${base}/Users/AuthenticateByName`)
    expect(JSON.parse(await authRequest.text())).toEqual({ Username: "listener", Pw: "test-password" })
    const provider = createStreamingProvider({ ...config, ...session })
    const tracks = await provider.playlistTracks("list")
    const [listRequest] = fetcher.mock.calls[2]
    expect(listRequest.credentials).toBe("same-origin")
    expect(listRequest.referrerPolicy).toBe("no-referrer")
    expect(listRequest.redirect).toBe("follow")
    expect(new URL(listRequest.url).pathname).toBe(`${base}/Playlists/list/Items`)
    expect(new URL(listRequest.url).searchParams.get("Fields")).toBe("DateCreated,Path")
    expect(listRequest.headers.get("X-Emby-Authorization")).toContain('Token="fixture-token"')
    if (type === "emby") expect(listRequest.headers.get("X-Emby-Authorization")).toMatch(/^Emby /)
    expect(tracks[0]).toMatchObject({ title: "Second", artists: [{ name: "Singer" }], duration: 90, trackNumber: 2, fileName: "Second.flac", createTime: Date.UTC(2025, 0, 1), updateTime: Date.UTC(2025, 0, 2) })
    expect(tracks[0]).not.toHaveProperty("url")
    expect(tracks[0]).not.toHaveProperty("cover")
    expect(tracks[0].streamingArtwork).toEqual({ id: "11", tag: "image-tag" })
    const artwork = new URL(provider.artworkUrl(tracks[0].streamingArtwork!)!)
    expect(artwork.pathname).toBe(`${base}/Items/11/Images/Primary`)
    expect(artwork.searchParams.get("api_key")).toBe("fixture-token")
    const stream = new URL(provider.playbackUrl("11"))
    expect(stream.pathname).toBe(`${base}/Audio/11/universal`)
    expect(stream.searchParams.get("api_key")).toBe("fixture-token")
    expect(stream.searchParams.get("UserId")).toBe("listener-id")
    expect(stream.searchParams.get("AudioBitRate")).toBe("320000")
    if (type === "emby") {
      expect(stream.searchParams.get("PlaySessionId")).toBeTruthy()
      expect(stream.searchParams.get("TranscodingProtocol")).toBeNull()
    } else {
      expect(stream.searchParams.get("TranscodingProtocol")).toBe("http")
    }
  })
})

const lyricTrack = { id: "7", title: "First", artists: [{ name: "Band" }] }

describe("reading provider lyrics", () => {
  it("preserves OpenSubsonic timestamps", async () => {
    const fetcher = vi.fn<(request: Request) => Promise<Response>>().mockResolvedValueOnce(Response.json({
      "subsonic-response": {
        status: "ok",
        lyricsList: {
          structuredLyrics: [
            { synced: false, line: [{ value: "First line, plain" }] },
            { synced: true, line: [{ start: 1_240, value: "First line" }, { start: 67_890, value: "Second line" }] },
          ],
        },
      },
    }))
    vi.stubGlobal("fetch", fetcher)
    const provider = createStreamingProvider({ ...account, type: "opensubsonic" })
    await expect(provider.lyrics("id-7", lyricTrack)).resolves.toBe("[00:01.24]First line\n[01:07.89]Second line")
    const request = new URL(fetcher.mock.calls[0][0].url)
    expect(request.searchParams.get("id")).toBe("id-7")
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it("falls back to the legacy Subsonic artist and title lookup", async () => {
    const fetcher = vi.fn<(request: Request) => Promise<Response>>()
    fetcher.mockResolvedValueOnce(Response.json({
      "subsonic-response": { status: "failed", error: { code: 70, message: "Unsupported method" } },
    }))
    fetcher.mockResolvedValueOnce(Response.json({
      "subsonic-response": { status: "ok", lyrics: { content: "Legacy lyrics" } },
    }))
    vi.stubGlobal("fetch", fetcher)
    const provider = createStreamingProvider({ ...account, type: "subsonic" })
    await expect(provider.lyrics("id-7", lyricTrack)).resolves.toBe("Legacy lyrics")
    const request = new URL(fetcher.mock.calls[1][0].url)
    expect(request.pathname).toBe("/library/rest/getLyrics")
    expect(request.searchParams.get("artist")).toBe("Band")
    expect(request.searchParams.get("title")).toBe("First")
  })

  it("converts Jellyfin tick offsets without changing untimed lines", async () => {
    const fetcher = vi.fn<(request: Request) => Promise<Response>>().mockResolvedValueOnce(Response.json({
      Lyrics: [{ Text: "Intro" }, { Text: "First line", Start: 12_400_000 }],
    }))
    vi.stubGlobal("fetch", fetcher)
    const provider = createStreamingProvider({ ...account, type: "jellyfin", accessToken: "fixture-token" })
    await expect(provider.lyrics("id-7", lyricTrack)).resolves.toBe("Intro\n[00:01.24]First line")
    expect(new URL(fetcher.mock.calls[0][0].url).pathname).toBe("/library/Audio/id-7/Lyrics")
  })
})
