// @vitest-environment jsdom
import { afterEach, expect, test, vi } from "vitest"

import { isStreamingTrackAvailable, removeServer, setStreamingEnabled, subscribeToStreamingServers } from "./servers"

const key = "music-web.streaming.v1"
const track = { id: JSON.stringify(["1", "2"]), title: "歌曲", artists: [], source: "streaming" }

afterEach(() => {
  localStorage.clear()
  window.dispatchEvent(new StorageEvent("storage"))
  vi.restoreAllMocks()
})

test("a stored server becomes available across tabs and survives a failed removal", () => {
  const listener = vi.fn()
  const unsubscribe = subscribeToStreamingServers(listener)
  try {
    localStorage.setItem(key, JSON.stringify({
      servers: [{ id: "1", name: "家庭音乐库", type: "navidrome", url: "https://music.example", username: "listener", password: "test" }],
      activeServerId: "1",
      enabled: true,
    }))
    window.dispatchEvent(new StorageEvent("storage", { key }))
    expect(isStreamingTrackAvailable(track)).toBe(true)
    expect(listener).toHaveBeenCalledTimes(1)

    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
      throw new DOMException("Storage full", "QuotaExceededError")
    })
    expect(() => removeServer("1")).toThrow("Storage full")
    setItem.mockRestore()
    expect(isStreamingTrackAvailable(track)).toBe(true)
    expect(listener).toHaveBeenCalledTimes(1)

    removeServer("1")
    expect(isStreamingTrackAvailable(track)).toBe(false)
    expect(listener).toHaveBeenCalledTimes(2)
    expect(JSON.parse(localStorage.getItem(key) ?? "")).toMatchObject({ servers: [], activeServerId: null })
  } finally {
    unsubscribe()
  }
})

test("a malformed server is discarded without losing valid servers or retaining its active ID", () => {
  const valid = { id: "1", name: "家庭音乐库", type: "navidrome", url: "https://music.example", username: "listener", password: "test" }
  localStorage.setItem(key, JSON.stringify({
    servers: [{ id: "broken", type: "unsupported" }, valid],
    activeServerId: "broken",
    enabled: true,
  }))
  window.dispatchEvent(new StorageEvent("storage", { key }))

  expect(isStreamingTrackAvailable(track)).toBe(true)
  setStreamingEnabled(false)
  expect(JSON.parse(localStorage.getItem(key) ?? "")).toEqual({ servers: [valid], activeServerId: null, enabled: false })
})
