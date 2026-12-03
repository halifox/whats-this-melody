// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { afterEach, expect, test, vi } from "vitest"

import { PlaybackHistory } from "@/features/now-playing/history-page"
import type { PlayerTrack } from "@/features/player/engine/player"
import { useSongActionPreferences } from "@/features/song-actions/song-action-preferences"
import { resetPreferences, updatePreferences } from "@/features/settings/preferences"
import { toNeteaseTrack } from "@/lib/netease"
import { CatalogTracks } from "./catalog-content"

const player = vi.hoisted(() => ({
  current: undefined as PlayerTrack | undefined,
  history: [] as PlayerTrack[],
  play: vi.fn(), playNext: vi.fn(), enqueue: vi.fn(), clearHistory: vi.fn(),
}))
const mobile = vi.hoisted(() => ({ value: false }))

vi.mock("@/features/player/player-context", () => ({ usePlayer: () => player }))
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => mobile.value }))

const first = toNeteaseTrack({
  id: 11, name: "Night Train (Live)", alias: ["Night Route"], mv: 777,
  no: 10, fee: 1, originCoverType: 1, mark: 1048576,
  ar: [{ name: "Coltrane (Artist)" }], al: { name: "Night Album (Deluxe)" },
})
const second = toNeteaseTrack({
  id: 12, name: "Blue Morning", no: 2, fee: 4, pc: { nickname: "Cloud file" }, size: 5_242_880, originCoverType: 2,
})

afterEach(() => {
  cleanup()
  resetPreferences()
  useSongActionPreferences.setState({ actions: {}, tags: {} })
  localStorage.clear()
  player.current = undefined
  player.history = []
  mobile.value = false
  vi.clearAllMocks()
})

test("temporarily sorts numerically, locates the current song through filters and pages, and returns to the toolbar", async () => {
  const user = userEvent.setup()
  player.current = second
  const tracks = [first, second]
  render(<CatalogTracks tracks={tracks} pageSize={1} filterable />)
  const table = screen.getByRole("table", { name: "歌曲" })
  expect(within(table).queryByRole("button", { name: "播放 Blue Morning" })).toBeNull()

  const search = screen.getByRole("searchbox")
  await user.type(search, "Night Route")
  await user.click(screen.getByRole("button", { name: "定位当前歌曲" }))
  expect((search as HTMLInputElement).value).toBe("")
  expect(document.activeElement).toBe(within(table).getByRole("button", { name: "播放 Blue Morning" }))

  await user.click(screen.getByRole("button", { name: "排序" }))
  await user.click(await screen.findByRole("menuitemradio", { name: "曲目序号" }))
  await user.click(screen.getByRole("button", { name: "播放全部" }))
  expect(player.play).toHaveBeenLastCalledWith(second, [second, first])
  expect(tracks).toEqual([first, second])

  await user.click(screen.getByRole("button", { name: "显示更多歌曲" }))
  await user.click(screen.getByRole("button", { name: "返回顶部" }))
  expect(document.activeElement).toBe(screen.getByRole("toolbar", { name: "歌曲列表操作" }))

  await user.type(search, "Blu Mornng")
  expect(within(table).getByRole("button", { name: "播放 Blue Morning" })).toBeTruthy()
  expect(within(table).queryByRole("button", { name: /Night Train/ })).toBeNull()
})

test("maps original song tags, respects aliases and optional file size, and links to the MV", () => {
  updatePreferences({ hideBracketedContent: true })
  render(<CatalogTracks tracks={[first, second]} showFileSize />)
  expect(screen.getByRole("columnheader", { name: "大小" })).toBeTruthy()
  for (const label of ["Night Train", "Coltrane", "Night Album", "VIP", "EP", "原唱", "翻唱", "云盘", "5 MiB"]) {
    expect(screen.getByText(label, { exact: true })).toBeTruthy()
  }
  expect(screen.queryByText(/Night Route|Deluxe|\(Artist\)/)).toBeNull()
  expect(screen.getByTitle("显式内容")).toBeTruthy()
  expect(screen.getByRole("link", { name: /观看 Night Train.*MV/ }).getAttribute("href")).toBe("/video?id=777&type=mv")
})

test("opens desktop context actions by right click and keyboard, with independent title and ID copy", async () => {
  const user = userEvent.setup()
  const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined)
  useSongActionPreferences.setState({ actions: { copyInfo: false, enqueue: false } })
  render(<CatalogTracks tracks={[first]} />)
  const play = screen.getByRole("button", { name: /播放 Night Train/ })

  fireEvent.contextMenu(play, { clientX: 15, clientY: 20 })
  const menu = await screen.findByRole("menu")
  expect(within(menu).queryByRole("menuitem", { name: "复制歌曲信息" })).toBeNull()
  expect(within(menu).queryByRole("menuitem", { name: "加入播放队列" })).toBeNull()
  await user.click(within(menu).getByRole("menuitem", { name: "复制歌曲名称" }))
  expect(writeText).toHaveBeenCalledWith(first.title)

  play.focus()
  await user.keyboard("{Shift>}{F10}{/Shift}")
  await user.click(await screen.findByRole("menuitem", { name: "复制歌曲 ID" }))
  expect(writeText).toHaveBeenCalledWith(first.id)
})

test("keeps the touch row actions button and respects configured visibility", async () => {
  const user = userEvent.setup()
  mobile.value = true
  useSongActionPreferences.setState({ actions: { copyTitle: false }, tags: { privilege: false } })
  render(<CatalogTracks tracks={[first]} />)
  expect(screen.queryByText("VIP")).toBeNull()
  await user.click(screen.getByRole("button", { name: /Night Train.*的操作/ }))
  expect(await screen.findByRole("menuitem", { name: "复制歌曲 ID" })).toBeTruthy()
  expect(screen.queryByRole("menuitem", { name: "复制歌曲名称" })).toBeNull()
})

test("plays all of the playback history in display order and keeps the individual enqueue action", async () => {
  const user = userEvent.setup()
  player.history = [second, first]
  render(<PlaybackHistory />)
  expect(screen.getByText("共 2 首")).toBeTruthy()
  await user.click(screen.getByRole("button", { name: "播放全部" }))
  expect(player.play).toHaveBeenLastCalledWith(second, [second, first])
  await user.click(within(screen.getAllByRole("listitem")[1]).getByRole("button", { name: "加入队列" }))
  expect(player.enqueue).toHaveBeenCalledWith(first)
})

test("only offers secondary sort fields known to the list", async () => {
  const user = userEvent.setup()
  const early = { ...first, duration: 10, fileName: "File 2.flac", createTime: 20, updateTime: 30 }
  const later = { ...second, duration: 20, fileName: "File 10.flac", createTime: 40, updateTime: 60 }
  render(<CatalogTracks tracks={[later, early]} />)
  await user.click(screen.getByRole("button", { name: "排序" }))
  for (const name of ["默认顺序", "标题", "歌手", "专辑", "曲目序号", "文件名", "时长", "大小", "添加时间", "更改时间"]) {
    expect(await screen.findByRole("menuitemradio", { name })).toBeTruthy()
  }
  await user.click(screen.getByRole("menuitemradio", { name: "文件名" }))
  await user.click(screen.getByRole("button", { name: "播放全部" }))
  expect(player.play).toHaveBeenLastCalledWith(early, [early, later])
  await user.click(screen.getByRole("button", { name: /排序/ }))
  await user.click(await screen.findByRole("menuitemradio", { name: "降序" }))
  await user.click(screen.getByRole("button", { name: "播放全部" }))
  expect(player.play).toHaveBeenLastCalledWith(later, [later, early])
})

test("latest music cover visibility also applies to song rows", () => {
  updatePreferences({ hiddenCovers: ["new"] })
  const decorated = { ...first, cover: "https://example.test/cover.jpg" }
  const view = render(<CatalogTracks tracks={[decorated]} coverScope="new" />)
  expect(view.container.querySelector(`img[src="${decorated.cover}"]`)).toBeNull()
  view.rerender(<CatalogTracks tracks={[decorated]} />)
  expect(view.container.querySelector(`img[src="${decorated.cover}"]`)).toBeTruthy()
})
