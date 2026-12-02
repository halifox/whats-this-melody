// @vitest-environment jsdom

import { afterEach, expect, test } from "vitest"
import { getLocalPlaylists, saveLocalPlaylist, removeLocalPlaylist } from "./local-playlists"

afterEach(() => {
  localStorage.clear()
  window.dispatchEvent(new StorageEvent("storage"))
})

test("browser playlists retain create, edit and delete locally without a NetEase profile", () => {
  const first = saveLocalPlaylist({ name: "练习歌单", description: "初始简介" })
  const second = saveLocalPlaylist({ name: "周末收藏", description: "" })
  expect(first.id).toMatch(/^\d{16}$/)
  expect(second.id).not.toBe(first.id)
  expect(getLocalPlaylists().map(({ name }) => name)).toEqual(["练习歌单", "周末收藏"])

  saveLocalPlaylist({ id: first.id, name: "练习记录", description: "更新简介" })
  expect(getLocalPlaylists()[0]).toMatchObject({ id: first.id, name: "练习记录", description: "更新简介", tracks: [] })

  removeLocalPlaylist(first.id)
  expect(getLocalPlaylists()).toEqual([second])
})

test("loads existing playlists and preserves their track metadata when writing", () => {
  const key = "music.playlists.local"
  const track = {
    id: "9007199254740993",
    title: "收藏",
    artists: [{ name: "合奏" }],
    source: "streaming",
    streamingArtwork: { id: "cover" },
  }
  const playlist = {
    id: "1",
    name: "现有歌单",
    description: "",
    tracks: [track],
    createdAt: 1,
    updatedAt: 1,
  }
  localStorage.setItem(key, JSON.stringify([
    { ...playlist, tracks: [{ id: "broken" }, track, null] },
    { id: "broken" },
  ]))
  window.dispatchEvent(new StorageEvent("storage", { key }))
  expect(getLocalPlaylists()).toEqual([playlist])

  saveLocalPlaylist({ name: "新歌单", description: "" })
  expect(JSON.parse(localStorage.getItem(key) ?? "")[0]).toEqual(playlist)
  localStorage.removeItem(key)
  window.dispatchEvent(new StorageEvent("storage", { key }))
  expect(getLocalPlaylists()).toEqual([])
})
