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
        searchResult3: { song: [{ id: "7", title: "First", artist: "Band", duration: 187 }] },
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
    const audio = new URL(page.tracks[0].url!)
    expect(audio.pathname).toBe("/library/rest/stream")
    expect(audio.searchParams.get("id")).toBe("7")
    expect(audio.searchParams.get("p")).toBeNull()
    for (const url of [request, audio]) {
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
      Items: [{ Id: "11", Name: "Second", Artists: ["Singer"], RunTimeTicks: 900000000, Type: "Audio" }],
    }))
    const config = { ...account, type }
    const session = await createStreamingProvider(config, fetcher).connect()
    expect(session).toEqual({ accessToken: "fixture-token", userId: "listener-id", version: "10.1.0" })
    const [authUrl, authRequest] = fetcher.mock.calls[0]
    expect(new URL(String(authUrl)).pathname).toBe("/library/Users/AuthenticateByName")
    expect(JSON.parse(String(authRequest?.body))).toEqual({ Username: "listener", Pw: "test-password" })
    const tracks = await createStreamingProvider({ ...config, ...session }, fetcher).playlistTracks("list")
    const [listUrl, listRequest] = fetcher.mock.calls[2]
    expect(new URL(String(listUrl)).pathname).toBe("/library/Playlists/list/Items")
    expect(new Headers(listRequest?.headers).get("X-Emby-Authorization")).toContain('Token="fixture-token"')
    expect(tracks[0]).toMatchObject({ title: "Second", artists: [{ name: "Singer" }], duration: 90 })
    const stream = new URL(tracks[0].url!)
    expect(stream.pathname).toBe("/library/Audio/11/universal")
    expect(stream.searchParams.get("api_key")).toBe("fixture-token")
    expect(stream.searchParams.get("UserId")).toBe("listener-id")
  })
})
