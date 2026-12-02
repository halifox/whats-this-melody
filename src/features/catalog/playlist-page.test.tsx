// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryNavigation } from '../../../tests/support/next-navigation'
import { afterEach, expect, test, vi } from "vitest"
import { stubNeteaseFetch } from "../../../tests/support/netease-fetch"
import { decodeEapiRequest } from "../../../tests/support/netease-wire"

import { saveLocalPlaylist } from "@/features/library/local-playlists"

import { PlaylistPage } from "./catalog-details"

const player = vi.hoisted(() => ({ play: vi.fn(), enqueue: vi.fn() }))

vi.mock("@/features/player/player-context", () => ({
  usePlayer: () => player,
}))
vi.mock("@/features/library/library-context", () => ({
  useLibrary: () => ({ profile: null, mode: null, canManageLibrary: false }),
}))
vi.mock("@/features/library/library-controls", () => ({
  LibraryResourceAction: () => null,
  PlaylistLibraryActions: () => null,
}))
vi.mock("@/features/song-actions", () => ({
  SongActions: () => null,
  BatchSongActions: () => null,
}))

afterEach(() => {
  cleanup()
  localStorage.clear()
  player.play.mockClear()
  vi.unstubAllGlobals()
})

test("restores missing public playlist tracks in playlist order and filters the visible queue", async () => {
  const songs = {
    first: { id: 11, name: "晨间", dt: 90000 },
    second: { id: 12, name: "海边", dt: 95000 },
    final: { id: "9007199254740993", name: "日落", dt: 100000, ar: [{ id: 82, name: "合奏" }] },
  }
  const missingIds: string[] = []
  const paths: string[] = []
  stubNeteaseFetch(vi.fn(async (input: Request) => {
    const url = new URL(input.url)
    paths.push(url.pathname)
    if (url.pathname.endsWith("/playlist/detail")) {
      return Response.json({ playlist: {
        id: 501,
        name: "夏日歌单",
        trackCount: 3,
        trackIds: Object.values(songs).map(({ id }) => ({ id })),
        tracks: [songs.first],
      } })
    }
    if (url.pathname.endsWith("/v3/song/detail")) {
      const { c } = decodeEapiRequest(url.pathname.slice("/api/netease-proxy".length), new URLSearchParams(await input.text()))
      missingIds.push(...Array.from(String(c).matchAll(/"id":(\d+)/g), (match) => match[1]))
      return Response.json({ songs: [songs.final, songs.second] })
    }
    throw new Error(`Unexpected fixture request: ${url.pathname}`)
  }))

  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryNavigation initialPath={"/playlist?id=501"}>
        <PlaylistPage />
      </MemoryNavigation>
    </QueryClientProvider>,
  )

  await screen.findByRole("heading", { name: "夏日歌单" })
  const list = await screen.findByRole("list")
  expect(within(list).getAllByRole("button", { name: /^播放 / }).map((button) => button.getAttribute("aria-label")))
    .toEqual(["播放 晨间", "播放 海边", "播放 日落"])
  expect(missingIds).toEqual(["12", "9007199254740993"])
  expect(paths).toEqual(["/api/netease-proxy/eapi/v6/playlist/detail", "/api/netease-proxy/eapi/v3/song/detail"])

  await userEvent.type(screen.getByRole("searchbox", { name: "筛选当前列表" }), "合奏")
  expect(within(list).getAllByRole("button", { name: /^播放 / }).map((button) => button.getAttribute("aria-label")))
    .toEqual(["播放 日落"])
  await userEvent.click(within(list).getByRole("button", { name: "播放 日落" }))
  const selected = expect.objectContaining({ id: "9007199254740993", playlistId: "501" })
  expect(player.play).toHaveBeenCalledWith(selected, [selected])
})

test("resolves a locally stored playlist on the same detail route without a NetEase request", async () => {
  const playlist = saveLocalPlaylist({ name: "浏览器歌单", description: "这份歌单保存在本机" })
  const fetch = vi.fn()
  vi.stubGlobal("fetch", fetch)

  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryNavigation initialPath={`/playlist?id=${playlist.id}`}>
        <PlaylistPage />
      </MemoryNavigation>
    </QueryClientProvider>,
  )

  expect(await screen.findByRole("heading", { name: "浏览器歌单" })).toBeTruthy()
  expect(screen.getByText("这份歌单保存在本机")).toBeTruthy()
  expect(fetch).not.toHaveBeenCalled()
})
