// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryNavigation } from '../../../tests/support/next-navigation'
import { afterEach, expect, test, vi } from "vitest"
import type { ReactNode } from "react"
import { stubNeteaseFetch } from "../../../tests/support/netease-fetch"
import { decodeXeapiRequest } from "../../../tests/support/netease-xeapi"

import { resetPreferences, updatePreferences } from "@/features/settings/preferences"

import { AlbumPage } from "./album-page"
import { ArtistPage } from "./artist-page"
import { PlaylistPage } from "./playlist-page"
import { Cover } from "./catalog-content"
import { ResourceHeader } from "./resource-header"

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
  SongContextMenu: ({ trigger }: { trigger: ReactNode }) => trigger,
}))

afterEach(() => {
  cleanup()
  resetPreferences()
  localStorage.clear()
  player.play.mockClear()
  player.enqueue.mockClear()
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
  let detailRequests = 0
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  stubNeteaseFetch(vi.fn(async (input: Request) => {
    const url = new URL(input.url)
    paths.push(url.pathname)
    if (url.pathname.endsWith("/playlist/detail")) {
      detailRequests++
      if (detailRequests === 2) return Response.json({ code: 500, message: "歌单暂时不可用" })
      return Response.json({ playlist: {
        id: 501,
        name: detailRequests > 1 ? "夏日歌单已更新" : "夏日歌单",
        tags: ["华语 / 流行"],
        trackCount: 3,
        trackIds: Object.values(songs).map(({ id }) => ({ id })),
        tracks: [songs.first],
      } })
    }
    if (url.pathname.endsWith("/v3/song/detail")) {
      const c = decodeXeapiRequest(new URLSearchParams(await input.text())).get("c")
      missingIds.push(...Array.from(String(c).matchAll(/"id":(\d+)/g), (match) => match[1]))
      return Response.json({ songs: [songs.final, songs.second], privileges: [{ id: songs.final.id, fee: 1 }] })
    }
    if (url.pathname.endsWith("/v2/resource/comments")) {
      return Response.json({ data: { comments: [{ commentId: 1, content: "评论示例" }] } })
    }
    throw new Error(`Unexpected fixture request: ${url.pathname}`)
  }))

  render(
    <QueryClientProvider client={client}>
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
  expect(screen.getByRole("link", { name: "华语 / 流行" }).getAttribute("href"))
    .toBe(`/wyy/discover/playlists?${new URLSearchParams({ cat: "华语 / 流行" })}`)
  const menuTrigger = screen.getByRole("button", { name: "更多操作" })
  menuTrigger.focus()
  await userEvent.keyboard("{ArrowDown}")
  expect((await screen.findByRole("menuitem", { name: "在网易云音乐打开" })).getAttribute("href"))
    .toBe("https://music.163.com/#/playlist?id=501")
  await userEvent.keyboard("{Escape}")

  fireEvent.change(screen.getByRole("searchbox", { name: "筛选当前列表" }), { target: { value: "合奏" } })
  expect(within(table).getAllByRole("button", { name: /^播放 / }).map((button) => button.getAttribute("aria-label")))
    .toEqual(["播放 日落"])
  await userEvent.click(within(table).getByRole("button", { name: "播放 日落" }))
  const selected = expect.objectContaining({ id: "9007199254740993", playlistId: "501", fee: 1 })
  expect(player.play).toHaveBeenCalledWith(selected, [selected])
  await userEvent.click(screen.getByRole("button", { name: "加入播放队列" }))
  expect(player.enqueue.mock.calls[0][0].map(({ id }: { id: string }) => id)).toEqual(["11", "12", "9007199254740993"])
  expect(player.play).toHaveBeenCalledTimes(1)
  fireEvent.change(screen.getByRole("searchbox", { name: "筛选当前列表" }), { target: { value: "无匹配" } })
  expect(screen.getByText("没有匹配的歌曲")).toBeTruthy()
  expect(screen.getByRole("button", { name: "播放当前列表" }).hasAttribute("disabled")).toBe(true)
  expect(screen.getByRole("button", { name: "播放全部" }).hasAttribute("disabled")).toBe(false)
  await userEvent.click(screen.getByRole("button", { name: "清除筛选" }))
  expect(within(screen.getByRole("table", { name: "歌曲" })).getAllByRole("button", { name: /^播放 / })).toHaveLength(3)

  fireEvent.change(screen.getByRole("searchbox", { name: "筛选当前列表" }), { target: { value: "合奏" } })
  const navigation = within(screen.getByRole("navigation", { name: "详情内容" }))
  await userEvent.click(navigation.getByRole("link", { name: "评论" }))
  expect(await screen.findByText("评论示例")).toBeTruthy()
  expect(navigation.getByRole("link", { name: "评论" }).getAttribute("aria-current")).toBe("page")
  expect(screen.queryByRole("table", { name: "歌曲" })).toBeNull()
  await userEvent.click(navigation.getByRole("link", { name: "歌曲" }))
  expect(within(screen.getByRole("table", { name: "歌曲" })).getAllByRole("button", { name: /^播放 / })).toHaveLength(1)
  expect(screen.queryByRole("button", { name: "刷新" })).toBeNull()
  await client.invalidateQueries({ queryKey: ["playlist", "501", "details"] })
  const retry = await screen.findByRole("button", { name: "重试" })
  expect(screen.getByRole("heading", { name: "夏日歌单" })).toBeTruthy()
  await userEvent.click(retry)
  expect(await screen.findByRole("heading", { name: "夏日歌单已更新" })).toBeTruthy()
  expect(detailRequests).toBe(3)
})

test("an old local playlist link uses the online details route", async () => {
  const id = "1730000000000000"
  localStorage.setItem("music.playlists.local", JSON.stringify([{
    id, name: "浏览器歌单", description: "", tracks: [], createdAt: 1730000000000, updatedAt: 1730000000000,
  }]))
  const requestedIds: string[] = []
  stubNeteaseFetch(async (request) => {
    const params = decodeXeapiRequest(new URLSearchParams(await request.text()))
    requestedIds.push(String(params.get("id")))
    return Response.json({ code: 200 })
  })

  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryNavigation initialPath={`/playlist?id=${id}`}>
        <PlaylistPage />
      </MemoryNavigation>
    </QueryClientProvider>,
  )

  expect(await screen.findByText("暂无内容")).toBeTruthy()
  expect(screen.queryByRole("heading", { name: "浏览器歌单" })).toBeNull()
  expect(requestedIds).toEqual([id])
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

test("private online playlists hide their comment link", async () => {
  stubNeteaseFetch(() => Response.json({ playlist: { id: 501, name: "私密歌单", privacy: 10, tracks: [] } }))
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryNavigation initialPath="/playlist?id=501"><PlaylistPage /></MemoryNavigation>
  </QueryClientProvider>)
  expect(await screen.findByRole("heading", { name: "私密歌单" })).toBeTruthy()
  expect(screen.queryByRole("link", { name: "评论" })).toBeNull()
})

test("album details use the page metadata preferences and provide inline comment navigation", async () => {
  updatePreferences({ playlistPageElements: { creator: false, time: false, description: false, tags: false } })
  stubNeteaseFetch((input) => {
    const path = new URL(input.url).pathname
    if (path.endsWith("/v1/album/900")) {
      return Response.json({ album: {
        id: 900, name: "样例专辑", artist: { name: "唱片歌手" }, description: "专辑简介", publishTime: 1700000000000, tags: ["独立"],
      }, songs: [{ id: 901, name: "专辑曲目" }] })
    }
    if (path.endsWith("/v2/resource/comments")) return Response.json({ data: { comments: [{ commentId: 2, content: "专辑留言" }] } })
    throw new Error(`Unexpected fixture request: ${path}`)
  })
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryNavigation initialPath="/album?id=900"><AlbumPage /></MemoryNavigation>
  </QueryClientProvider>)
  expect(await screen.findByRole("heading", { name: "样例专辑" })).toBeTruthy()
  expect(screen.queryByText("唱片歌手")).toBeNull()
  expect(screen.queryByText("专辑简介")).toBeNull()
  expect(screen.queryByText("独立")).toBeNull()
  const menuTrigger = screen.getByRole("button", { name: "更多操作" })
  menuTrigger.focus()
  await userEvent.keyboard("{ArrowDown}")
  expect((await screen.findByRole("menuitem", { name: "在网易云音乐打开" })).getAttribute("href")).toBe("https://music.163.com/#/album?id=900")
  await userEvent.keyboard("{Escape}")
  expect(screen.queryByRole("button", { name: "刷新" })).toBeNull()
  await userEvent.click(within(screen.getByRole("navigation", { name: "详情内容" })).getByRole("link", { name: "评论" }))
  expect(await screen.findByText("专辑留言")).toBeTruthy()
})

test("artist details expose aliases, identity, description, and links to resource counts", async () => {
  stubNeteaseFetch((input) => {
    const path = new URL(input.url).pathname
    if (path.endsWith("/artist/head/info/get")) return Response.json({ data: {
      artist: { id: 80, name: "艺人小样", alias: ["别名"], musicSize: 31, albumSize: 4, mvSize: 2, description: "歌手简介" },
      identify: { imageDesc: "独立音乐人" },
    } })
    if (path.endsWith("/v1/artist/songs")) return Response.json({ songs: [{ id: 81, name: "歌手单曲" }] })
    throw new Error(`Unexpected fixture request: ${path}`)
  })
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <MemoryNavigation initialPath="/artist/songs?id=80"><ArtistPage /></MemoryNavigation>
  </QueryClientProvider>)
  expect(await screen.findByRole("heading", { name: "艺人小样" })).toBeTruthy()
  for (const text of ["别名", "独立音乐人", "歌手简介"]) expect(screen.getByText(text)).toBeTruthy()
  expect(screen.getByRole("link", { name: "单曲 31" }).getAttribute("href")).toBe("/wyy/artist/songs?id=80")
  expect(screen.getByRole("link", { name: "专辑 4" }).getAttribute("href")).toBe("/wyy/artist/albums?id=80")
  expect(screen.getByRole("link", { name: "MV 2" }).getAttribute("href")).toBe("/wyy/artist/videos?id=80")
  const menuTrigger = screen.getByRole("button", { name: "更多操作" })
  menuTrigger.focus()
  await userEvent.keyboard("{ArrowDown}")
  expect((await screen.findByRole("menuitem", { name: "在网易云音乐打开" })).getAttribute("href")).toBe("https://music.163.com/#/artist?id=80")
})

test("resource metadata retains arbitrary continuous text", () => {
  const metadata = "连续创作者".repeat(100)
  render(<ResourceHeader name="歌单" details={<span>{metadata}</span>} />)
  expect(screen.getByText(metadata)).toBeTruthy()
})
