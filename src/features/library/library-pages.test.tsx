// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen, waitFor, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, expect, test, vi } from "vitest"
import type { ReactNode } from "react"

import { MemoryNavigation } from "../../../tests/support/next-navigation"
import { stubNeteaseFetch } from "../../../tests/support/netease-fetch"
import { CloudPage } from "./cloud-page"
import { DailySongsPage } from "./daily-songs-page"
import { LibraryPage } from "./library-page"
import { LikedSongsPage } from "./liked-songs-page"

vi.mock("@/features/library/library-context", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/features/library/library-context")>(),
  useLibrary: () => ({ profile: { id: "12" }, mode: "cookie", canManageLibrary: true, likedSongIds: new Set() }),
}))
vi.mock("@/features/player/player-context", () => ({
  usePlayer: () => ({ play: vi.fn(), queue: [], getSnapshot: () => ({ mode: "normal", status: "idle" }) }),
}))
vi.mock("@/features/song-actions", () => ({
  SongActions: () => null,
  BatchSongActions: () => null,
  SongContextMenu: ({ trigger }: { trigger: ReactNode }) => trigger,
}))

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function mount(path: string, children: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const view = render(<QueryClientProvider client={client}><MemoryNavigation initialPath={path}>{children}</MemoryNavigation></QueryClientProvider>)
  return { client, ...view }
}

test("collection tabs expose five account counts and keep created and saved playlists separate", async () => {
  stubNeteaseFetch((input) => {
    const path = new URL(input.url).pathname
    if (path.endsWith("/subcount")) return Response.json({
      code: 200, createdPlaylistCount: 2, subPlaylistCount: 3, albumCount: 6, artistCount: 7, mvCount: 8, djRadioCount: 9,
    })
    if (path.endsWith("/user/playlist")) return Response.json({ code: 200, playlist: [
      { id: 101, name: "创建歌单", trackCount: 7, creator: { userId: 12, nickname: "创建者" } },
      { id: 102, name: "收藏歌单", creator: { userId: 13 } },
    ] })
    throw new Error(`Unexpected fixture request: ${path}`)
  })
  mount("/like/playlists", <LibraryPage kind="playlists" />)
  for (const [name, segment] of [["歌单 5", "playlists"], ["专辑 6", "albums"], ["歌手 7", "artists"], ["视频 8", "videos"], ["播客 9", "radios"]]) {
    expect((await screen.findByRole("link", { name })).getAttribute("href")).toBe(`/wyy/like/${segment}`)
  }
  const card = await screen.findByRole("link", { name: "创建歌单" })
  expect(card.getAttribute("href")).toBe("/wyy/playlist?id=101")
  expect(within(card).getAllByText("7 首")).toHaveLength(1)
  expect(within(card).getByText("创建者")).toBeTruthy()
  expect(within(card.parentElement!).queryByRole("button")).toBeNull()
  expect(screen.queryByText("收藏歌单")).toBeNull()
  await userEvent.click(screen.getByRole("button", { name: "我收藏的" }))
  expect(await screen.findByText("收藏歌单")).toBeTruthy()
  expect(screen.queryByText("创建歌单")).toBeNull()
})

test.each([0, 2])("shows %i saved albums before opening the album tab when the account count is missing", async (albumCount) => {
  stubNeteaseFetch((input) => {
    const path = new URL(input.url).pathname
    if (path.endsWith("/subcount")) return Response.json({ code: 200, createdPlaylistCount: 11, artistCount: 1 })
    if (path.endsWith("/user/playlist")) return Response.json({ code: 200, playlist: [] })
    if (path.endsWith("/album/sublist")) return Response.json({
      code: 200, data: Array.from({ length: albumCount }, (_, i) => ({ id: i + 1, name: `收藏专辑 ${i + 1}` })),
    })
    throw new Error(`Unexpected fixture request: ${path}`)
  })

  mount("/like/playlists", <LibraryPage kind="playlists" />)
  expect((await screen.findByRole("link", { name: `专辑 ${albumCount}` })).getAttribute("href")).toBe("/wyy/like/albums")
})

test("liked songs expose the original playlist's share resource", async () => {
  stubNeteaseFetch((input) => {
    const path = new URL(input.url).pathname
    const playlist = { id: 501, name: "喜欢的歌", specialType: 5, creator: { userId: 12 }, tracks: [{ id: 31, name: "喜欢的曲目" }] }
    if (path.endsWith("/user/playlist")) return Response.json({ code: 200, playlist: [playlist] })
    if (path.endsWith("/playlist/detail")) return Response.json({ code: 200, playlist })
    throw new Error(`Unexpected fixture request: ${path}`)
  })
  mount("/like-songs", <LikedSongsPage />)
  const user = userEvent.setup()
  await user.click(await screen.findByRole("button", { name: "更多操作" }))
  expect((await screen.findByRole("menuitem", { name: "在网易云音乐打开" })).getAttribute("href")).toBe("https://music.163.com/#/playlist?id=501")
  await user.click(screen.getByRole("menuitem", { name: "复制分享链接" }))
  expect(await navigator.clipboard.readText()).toBe("https://music.163.com/#/playlist?id=501")
  expect(await screen.findByText("喜欢的曲目")).toBeTruthy()
})

test("daily recommendation shows the successful fetch time and keeps it when a refresh fails", async () => {
  vi.useFakeTimers({ toFake: ["Date"] })
  const successAt = new Date(2026, 11, 3, 5, 45)
  vi.setSystemTime(successAt)
  let loads = 0
  stubNeteaseFetch(() => {
    loads++
    if (loads === 2) return Response.json({ code: 500, message: "暂时无法刷新" })
    return Response.json({ code: 200, data: { dailySongs: [{ id: 51, name: "每日曲目" }] } })
  })
  const { client, container } = mount("/daily-songs", <DailySongsPage />)
  expect(screen.getByText("每日 6:00 更新")).toBeTruthy()
  expect(container.querySelector("time")).toBeNull()
  expect(await screen.findByText("每日曲目")).toBeTruthy()
  expect(container.querySelector("time")?.dateTime).toBe(successAt.toISOString())
  expect(client.getQueryCache().getAll()[0].queryKey.at(-1)).toBe(new Date(2026, 11, 2).toDateString())
  expect(screen.queryByRole("button", { name: "刷新" })).toBeNull()
  const retryAt = new Date(2026, 11, 3, 5, 50)
  vi.setSystemTime(retryAt)
  await client.invalidateQueries({ queryKey: ["library", "12", "cookie", "daily"] })
  const retry = await screen.findByRole("button", { name: "重试" })
  expect(container.querySelector("time")?.dateTime).toBe(successAt.toISOString())
  expect(screen.getByText("每日曲目")).toBeTruthy()
  await userEvent.click(retry)
  await waitFor(() => expect(container.querySelector("time")?.dateTime).toBe(retryAt.toISOString()))
  expect(screen.queryByRole("alert")).toBeNull()
})

test("cloud tracks render file sizes from inventory metadata", async () => {
  stubNeteaseFetch(() => Response.json({ code: 200, data: [{ songId: 31, songName: "云盘曲目", fileSize: "10485760" }] }))
  mount("/cloud", <CloudPage />)
  expect(await screen.findByText("云盘曲目")).toBeTruthy()
  expect(screen.getByRole("columnheader", { name: "大小" })).toBeTruthy()
  expect(screen.getByRole("cell", { name: /10.*MB|10.*MiB/ })).toBeTruthy()
})
