/// <reference types="node" />

import { createHash } from "node:crypto"
import { describe, expect, it, vi } from "vitest"
import { createStreamingProvider } from "./providers"

const account = {
  id: "s1", name: "Fixture", url: "https://media.example.test/library/",
  username: "listener", password: "test-password",
}

describe("connecting to a streaming library", () => {
  it.each(["navidrome", "subsonic", "opensubsonic"] as const)("%s signs each request and exposes playable tracks", async (type) => {
    const fetcher = vi.fn<typeof fetch>()
    fetcher.mockResolvedValueOnce(Response.json({ "subsonic-response": { status: "ok", version: "1.16.1" } }))
    fetcher.mockResolvedValueOnce(Response.json({
      "subsonic-response": {
        status: "ok",
        searchResult3: { song: [{ id: "7", title: "First", artist: "Band", duration: 187, coverArt: "sub-cover" }] },
      },
    }))
    const provider = createStreamingProvider({ ...account, type }, fetcher)
    expect(await provider.connect()).toMatchObject({ version: "1.16.1" })
    const page = await provider.songs({ offset: 25, limit: 10 })
    const request = new URL(String(fetcher.mock.calls[1][0]))
    expect(request.pathname).toBe("/library/rest/search3")
    expect(request.searchParams.get("songOffset")).toBe("25")
    expect(request.searchParams.get("songCount")).toBe("10")
    expect(page).toMatchObject({ tracks: [{ title: "First", artists: [{ name: "Band" }], duration: 187 }] })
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

  it.each(["jellyfin", "emby"] as const)("%s authenticates and loads playable playlist items", async (type) => {
    const fetcher = vi.fn<typeof fetch>()
    fetcher.mockResolvedValueOnce(Response.json({ AccessToken: "fixture-token", User: { Id: "listener-id" } }))
    fetcher.mockResolvedValueOnce(Response.json({ Version: "10.1.0" }))
    fetcher.mockResolvedValueOnce(Response.json({
      Items: [{ Id: "11", Name: "Second", Artists: ["Singer"], RunTimeTicks: 900000000, Type: "Audio", ImageTags: { Primary: "image-tag" } }],
    }))
    const config = { ...account, type }
    const base = type === "emby" ? "/library/emby" : "/library"
    const session = await createStreamingProvider(config, fetcher).connect()
    expect(session).toEqual({ accessToken: "fixture-token", userId: "listener-id", version: "10.1.0" })
    const [authUrl, authRequest] = fetcher.mock.calls[0]
    expect(new URL(String(authUrl)).pathname).toBe(`${base}/Users/AuthenticateByName`)
    expect(JSON.parse(String(authRequest?.body))).toEqual({ Username: "listener", Pw: "test-password" })
    const provider = createStreamingProvider({ ...config, ...session }, fetcher)
    const tracks = await provider.playlistTracks("list")
    const [listUrl, listRequest] = fetcher.mock.calls[2]
    expect(new URL(String(listUrl)).pathname).toBe(`${base}/Playlists/list/Items`)
    expect(new Headers(listRequest?.headers).get("X-Emby-Authorization")).toContain('Token="fixture-token"')
    if (type === "emby") expect(new Headers(listRequest?.headers).get("X-Emby-Authorization")).toMatch(/^Emby /)
    expect(tracks[0]).toMatchObject({ title: "Second", artists: [{ name: "Singer" }], duration: 90 })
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
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({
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
    const provider = createStreamingProvider({ ...account, type: "opensubsonic" }, fetcher)
    await expect(provider.lyrics("id-7", lyricTrack)).resolves.toBe("[00:01.24]First line\n[01:07.89]Second line")
    const request = new URL(String(fetcher.mock.calls[0][0]))
    expect(request.searchParams.get("id")).toBe("id-7")
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it("falls back to the legacy Subsonic artist and title lookup", async () => {
    const fetcher = vi.fn<typeof fetch>()
    fetcher.mockResolvedValueOnce(Response.json({
      "subsonic-response": { status: "failed", error: { code: 70, message: "Unsupported method" } },
    }))
    fetcher.mockResolvedValueOnce(Response.json({
      "subsonic-response": { status: "ok", lyrics: { content: "Legacy lyrics" } },
    }))
    const provider = createStreamingProvider({ ...account, type: "subsonic" }, fetcher)
    await expect(provider.lyrics("id-7", lyricTrack)).resolves.toBe("Legacy lyrics")
    const request = new URL(String(fetcher.mock.calls[1][0]))
    expect(request.pathname).toBe("/library/rest/getLyrics")
    expect(request.searchParams.get("artist")).toBe("Band")
    expect(request.searchParams.get("title")).toBe("First")
  })

  it("converts Jellyfin tick offsets without changing untimed lines", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({
      Lyrics: [{ Text: "Intro" }, { Text: "First line", Start: 12_400_000 }],
    }))
    const provider = createStreamingProvider({ ...account, type: "jellyfin", accessToken: "fixture-token" }, fetcher)
    await expect(provider.lyrics("id-7", lyricTrack)).resolves.toBe("Intro\n[00:01.24]First line")
    expect(new URL(String(fetcher.mock.calls[0][0])).pathname).toBe("/library/Audio/id-7/Lyrics")
  })
})
