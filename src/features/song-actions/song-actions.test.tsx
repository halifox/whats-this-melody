// @vitest-environment jsdom

import { cleanup, render, screen, within } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryNavigation } from '../../../tests/support/next-navigation'
import { usePathname, useSearchParams } from "next/navigation"
import { afterEach, expect, test, vi } from "vitest"

import type { PlayerTrack } from "@/features/player/player-context"
import { BatchSongActions, SongActions } from "."
import { tracksToCsv } from "./batch-song-actions"

const player = vi.hoisted(() => ({ play: vi.fn(), playNext: vi.fn(), enqueue: vi.fn() }))
vi.mock("@/features/player/player-context", () => ({ usePlayer: () => player }))
const first: PlayerTrack = { id: "1", title: "雨", artists: [{ id: "11", name: "小提琴" }], album: { id: "12", name: "天气" }, duration: 61 }
const other: PlayerTrack = { id: "2", title: "晴", artists: [{ name: "鼓" }] }

function Location() {
  const pathname = usePathname()
  const search = useSearchParams().toString()
  return <output aria-label="当前页面">{pathname}{search ? `?${search}` : ""}</output>
}

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

test("puts a track next and links to its artist from the row menu", async () => {
  const user = userEvent.setup()
  render(<MemoryNavigation><SongActions track={first} /><Location /></MemoryNavigation>)
  await user.click(screen.getByRole("button", { name: "雨 的操作" }))
  await user.click(await screen.findByRole("menuitem", { name: "下一首播放" }))
  expect(player.playNext).toHaveBeenCalledWith(first)
  await user.click(screen.getByRole("button", { name: "雨 的操作" }))
  await user.click(await screen.findByRole("menuitem", { name: "查看歌手" }))
  expect(screen.getByLabelText("当前页面").textContent).toBe("/wyy/artist/songs?id=11")
})

test("opens the quality download dialog for only the chosen row", async () => {
  const user = userEvent.setup()
  render(<MemoryNavigation><SongActions track={first} /></MemoryNavigation>)
  await user.click(screen.getByRole("button", { name: "雨 的操作" }))
  await user.click(await screen.findByRole("menuitem", { name: "下载歌曲" }))
  const dialog = await screen.findByRole("dialog", { name: "下载歌曲" })
  expect(within(dialog).getByText("共 1 首歌曲，文件将由浏览器保存。")).toBeTruthy()
})

test("selects the filtered songs, preserves selections across filters, and passes them to playlist actions", async () => {
  const user = userEvent.setup()
  const add = vi.fn()
  render(<MemoryNavigation><BatchSongActions tracks={[first, other]} onAddToPlaylist={add} /></MemoryNavigation>)
  await user.click(screen.getByRole("button", { name: "批量操作" }))
  const dialog = await screen.findByRole("dialog", { name: "批量操作" })
  const filter = within(dialog).getByRole("textbox", { name: "筛选歌曲" })
  await user.type(filter, "小提琴")
  await user.click(within(dialog).getByRole("button", { name: "全选当前结果" }))
  expect(within(dialog).getAllByRole("checkbox")).toHaveLength(1)
  await user.clear(filter)
  await user.click(within(dialog).getByRole("checkbox", { name: /晴/ }))
  await user.click(within(dialog).getByRole("button", { name: "添加到歌单" }))
  expect(add).toHaveBeenCalledWith([first, other])
  await user.click(within(dialog).getByRole("button", { name: "下载歌曲" }))
  const download = await screen.findByRole("dialog", { name: "下载歌曲" })
  expect(within(download).getByText("共 2 首歌曲，文件将由浏览器保存。")).toBeTruthy()
})

test("exports CSV with BOM, escaped quotes, duration and inert spreadsheet formulas", () => {
  const csv = tracksToCsv([{ ...first, title: '=1+2', album: { name: 'Some "Quotes", Vol. 2' } }])
  expect(csv).toBe('\uFEFF"标题","歌手","专辑","时长"\r\n"\'=1+2","小提琴","Some ""Quotes"", Vol. 2","01:01"')
})


test("removal requires confirmation and cancellation preserves the song", async () => {
  const user = userEvent.setup()
  const remove = vi.fn().mockResolvedValue(undefined)
  render(<MemoryNavigation><SongActions track={first} onRemoveFromPlaylist={remove} /></MemoryNavigation>)
  await user.click(screen.getByRole("button", { name: "雨 的操作" }))
  await user.click(await screen.findByRole("menuitem", { name: "从当前列表移除" }))
  expect(remove).not.toHaveBeenCalled()
  await user.click(screen.getByRole("button", { name: "取消" }))
  expect(remove).not.toHaveBeenCalled()
  await user.click(screen.getByRole("button", { name: "雨 的操作" }))
  await user.click(await screen.findByRole("menuitem", { name: "从当前列表移除" }))
  await user.click(screen.getByRole("button", { name: "移除 1 首歌曲" }))
  expect(remove).toHaveBeenCalledWith([first])
})
