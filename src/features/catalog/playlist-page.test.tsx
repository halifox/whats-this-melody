// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryNavigation } from '../../../tests/support/next-navigation'
import { afterEach, expect, test, vi } from "vitest"
import { stubNeteaseFetch } from "../../../tests/support/netease-fetch"
import { decodeXeapiRequest } from "../../../tests/support/netease-xeapi"

import { saveLocalPlaylist } from "@/features/library/local-playlists"

import { PlaylistPage } from "./playlist-page"
import { Cover } from "./catalog-content"
import { ResourceCommentLink, ResourceHeader } from "./resource-header"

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
      const c = decodeXeapiRequest(new URLSearchParams(await input.text())).get("c")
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
  const table = await screen.findByRole("table", { name: "歌曲" })
  expect(within(table).getAllByRole("button", { name: /^播放 / }).map((button) => button.getAttribute("aria-label")))
    .toEqual(["播放 晨间", "播放 海边", "播放 日落"])
  expect(missingIds).toEqual(["12", "9007199254740993"])
  expect(paths).toEqual(["/api/netease-proxy/xeapi/v6/playlist/detail", "/api/netease-proxy/xeapi/v3/song/detail"])

  await userEvent.type(screen.getByRole("searchbox", { name: "筛选当前列表" }), "合奏")
  expect(within(table).getAllByRole("button", { name: /^播放 / }).map((button) => button.getAttribute("aria-label")))
    .toEqual(["播放 日落"])
  await userEvent.click(within(table).getByRole("button", { name: "播放 日落" }))
  const selected = expect.objectContaining({ id: "9007199254740993", playlistId: "501" })
  expect(player.play).toHaveBeenCalledWith(selected, [selected])
  await userEvent.clear(screen.getByRole("searchbox", { name: "筛选当前列表" }))
  await userEvent.type(screen.getByRole("searchbox", { name: "筛选当前列表" }), "无匹配")
  expect(screen.getByText("没有匹配的歌曲")).toBeTruthy()
  expect(screen.getByRole("button", { name: "播放全部" }).hasAttribute("disabled")).toBe(true)
  await userEvent.click(screen.getByRole("button", { name: "清除筛选" }))
  expect(within(screen.getByRole("table", { name: "歌曲" })).getAllByRole("button", { name: /^播放 / })).toHaveLength(3)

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

test("failed cover URL uses the fallback and a changed URL can load", () => {
  const view = render(<Cover url="https://example.com/broken.jpg" />)
  fireEvent.error(view.container.querySelector("img")!)
  expect(view.container.querySelector("img")).toBeNull()
  view.rerender(<Cover url="https://example.com/replacement.jpg" />)
  expect(view.container.querySelector("img")?.getAttribute("src")).toBe("https://example.com/replacement.jpg")
})

test("playlist failure retains a stable page heading and offers retry", async () => {
  stubNeteaseFetch(vi.fn(async () => Response.json({ code: 500, message: "歌单暂时不可用" })))
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryNavigation initialPath="/playlist?id=999"><PlaylistPage /></MemoryNavigation>
  </QueryClientProvider>)
  expect(screen.getByRole("heading", { level: 1, name: "歌单" })).toBeTruthy()
  expect(await screen.findByRole("button", { name: "重试" })).toBeTruthy()
  expect(screen.queryByText("暂无歌曲")).toBeNull()
})

test("resource comments preserve link semantics and encode the resource", () => {
  render(<MemoryNavigation initialPath="/playlist?id=501"><ResourceCommentLink id="501" type={2} /></MemoryNavigation>)
  expect(screen.getByRole("link", { name: "评论" }).getAttribute("href")).toBe("/comment?id=501&type=2")
  expect(screen.queryByRole("button", { name: "评论" })).toBeNull()
})

test("resource metadata retains arbitrary continuous text", () => {
  const metadata = "连续创作者".repeat(100)
  render(<ResourceHeader name="歌单" details={<span>{metadata}</span>} />)
  expect(screen.getByText(metadata)).toBeTruthy()
})
