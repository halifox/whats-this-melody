// @vitest-environment jsdom

import { afterEach, expect, test } from "vitest"
import { getLocalPlaylists, saveLocalPlaylist, removeLocalPlaylist } from "./local-playlists"

afterEach(() => localStorage.clear())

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
