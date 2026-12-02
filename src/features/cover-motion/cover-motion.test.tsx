// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { afterEach, expect, test, vi } from "vitest"
import { stubNeteaseFetch } from "../../../tests/support/netease-fetch"
import { decodeEapiRequest } from "../../../tests/support/netease-wire"

import { LibraryContext, type LibraryContextValue } from "@/features/library/library-context"
import type { PlayerTrack } from "@/features/player/player-context"
import { CoverMotion } from "."

const track: PlayerTrack = { id: "123", title: "Rain", source: "netease", artists: [], cover: "https://images.test/album.jpg" }
const account: LibraryContextValue = {
  profile: { id: "1", name: "Listener" },
  mode: "qr", canManageLibrary: true, isRestoring: false, notice: "", accounts: [], likedSongIds: new Set(),
  openLogin: vi.fn(), logout: vi.fn(), switchAccount: vi.fn(), removeAccount: vi.fn(),
  toggleSongLike: vi.fn(), openAddToPlaylist: vi.fn(), getActiveAccount: vi.fn(), requireAccount: vi.fn(), showNotice: vi.fn(),
}

function artwork(client: QueryClient, song: PlayerTrack, enabled: boolean, auth = account) {
  return (
    <LibraryContext.Provider value={auth}>
      <QueryClientProvider client={client}>
        <img src={song.cover} alt={`${song.title} 封面`} />
        <CoverMotion track={song} enabled={enabled} />
      </QueryClientProvider>
    </LibraryContext.Provider>
  )
}

function mockMotionPreference() {
  const events = new EventTarget()
  const media = {
    matches: false,
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
  }
  vi.stubGlobal("matchMedia", vi.fn(() => media))
  return (matches: boolean) => {
    media.matches = matches
    events.dispatchEvent(new Event("change"))
  }
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

test("requests the current song video and leaves the album art visible after a media failure", async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ code: 200, data: { videoPlayUrl: "http://covers.test/rain.mp4" } })))
  stubNeteaseFetch(fetch)
  mockMotionPreference()
  const client = new QueryClient()
  const { container } = render(artwork(client, track, true))
  const video = await waitFor(() => {
    const item = container.querySelector("video")
    if (!item) throw new Error("No dynamic cover")
    return item
  })

  await expectCoverRequest(fetch.mock.calls[0][0], "123")
  expect(video.getAttribute("src")).toBe("https://covers.test/rain.mp4")
  expect(video.muted).toBe(true)
  expect(video.playsInline).toBe(true)
  expect(video.autoplay).toBe(true)
  fireEvent.playing(video)
  expect(video.classList.contains("opacity-100")).toBe(true)
  fireEvent.error(video)
  expect(container.querySelector("video")).toBeNull()
  expect(screen.getByRole("img", { name: "Rain 封面" }).getAttribute("src")).toBe(track.cover)
})

test("skips disabled, guest, streaming and radio covers and hides video when motion preferences change", async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ code: 200, data: { videoPlayUrl: "https://covers.test/cover.mp4" } })))
  stubNeteaseFetch(fetch)
  const reduceMotion = mockMotionPreference()
  const client = new QueryClient()
  const view = render(artwork(client, track, false))
  view.rerender(artwork(client, track, true, { ...account, canManageLibrary: false }))
  view.rerender(artwork(client, { ...track, source: "streaming" }, true))
  view.rerender(artwork(client, { ...track, commentType: 4 }, true))
  expect(fetch).not.toHaveBeenCalled()
  view.rerender(artwork(client, track, true))
  await waitFor(() => expect(view.container.querySelector("video")).toBeTruthy())
  act(() => reduceMotion(true))
  expect(view.container.querySelector("video")).toBeNull()
})

test("removes the prior video immediately on track change and uses static art when no video exists", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ code: 200, data: { videoPlayUrl: "https://covers.test/rain.mp4" } })))
    .mockResolvedValueOnce(new Response(JSON.stringify({ code: 200, data: {} })))
  stubNeteaseFetch(fetch)
  mockMotionPreference()
  const client = new QueryClient()
  const view = render(artwork(client, track, true))
  await waitFor(() => expect(view.container.querySelector("video")).toBeTruthy())
  view.rerender(artwork(client, { ...track, id: "456", title: "Sun" }, true))
  expect(view.container.querySelector("video")).toBeNull()
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
  await expectCoverRequest(fetch.mock.calls[1][0], "456")
  expect(screen.getByRole("img", { name: "Sun 封面" })).toBeTruthy()
})

test("returns to static art at the end and replays only while the cover is active", async () => {
  stubNeteaseFetch(vi.fn().mockResolvedValue(new Response(JSON.stringify({
    code: 200, data: { videoPlayUrl: "https://covers.test/rain.mp4" },
  }))))
  mockMotionPreference()
  const client = new QueryClient()
  const view = render(artwork(client, track, true))
  const video = await waitFor(() => {
    const item = view.container.querySelector("video")
    if (!item) throw new Error("No dynamic cover")
    return item
  })
  const play = vi.spyOn(video, "play").mockResolvedValue()
  vi.useFakeTimers()
  try {
    fireEvent.playing(video)
    fireEvent.ended(video)
    expect(video.classList.contains("opacity-0")).toBe(true)
    act(() => vi.advanceTimersByTime(1999))
    expect(play).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(1))
    expect(play).toHaveBeenCalledTimes(1)

    fireEvent.ended(video)
    view.rerender(artwork(client, track, false))
    act(() => vi.advanceTimersByTime(2000))
    expect(play).toHaveBeenCalledTimes(1)
  } finally {
    vi.useRealTimers()
  }
})

async function expectCoverRequest(request: Request, songId: string) {
  const url = new URL(request.url)
  expect(url.href).toBe(location.origin + "/api/netease-proxy/eapi/songplay/dynamic-cover")
  const fields = decodeEapiRequest(url.pathname.slice("/api/netease-proxy".length), new URLSearchParams(await request.clone().text()))
  expect(fields.songId).toBe(songId)
}
