// @vitest-environment jsdom

import { act, renderHook } from "@testing-library/react"
import { afterEach, beforeEach, expect, test, vi } from "vitest"
import { storeSession } from "@/features/library/library-session"
import { PlayerProvider, usePlayer } from "@/features/player/player-context"
import { setNeteaseCookie } from "@/lib/netease-session"
import { stubNeteaseFetch } from "../../../tests/support/netease-fetch"
import { useResourcePlayback } from "./resource-playback"

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, "load").mockImplementation(() => {})
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue()
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
  setNeteaseCookie()
})

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve }
}

test("a pending card does not replace an explicitly selected song", async () => {
  const resolveUrl = vi.fn().mockResolvedValue("https://audio.example.test/track.mp3")
  const pending = deferred<Response>()
  const requesting = deferred<void>()
  stubNeteaseFetch(() => {
    requesting.resolve()
    return pending.promise
  })
  const { result } = renderHook(() => ({ player: usePlayer(), card: useResourcePlayback("album") }), {
    wrapper: ({ children }) => <PlayerProvider resolveURL={resolveUrl}>{children}</PlayerProvider>,
  })

  let card: Promise<void> | undefined
  act(() => { card = result.current.card.play("631") })
  await requesting.promise
  await act(() => result.current.player.play({ id: "21", title: "后选单曲", artists: [] }))
  await act(async () => {
    pending.resolve(Response.json({ code: 200, songs: [{ id: 43, name: "专辑测试曲" }] }))
    await card
  })

  expect(result.current.player.current?.id).toBe("21")
  expect(resolveUrl).toHaveBeenCalledTimes(1)
})

test("a delayed collection from a previous account does not reach the player", async () => {
  const resolveUrl = vi.fn().mockResolvedValue("https://audio.example.test/track.mp3")
  const pending = deferred<Response>()
  const requesting = deferred<void>()
  const setSession = (id: string) => {
    const cookie = `MUSIC_U=fixture-${id};`
    storeSession({ mode: "cookie", profile: { id, name: `账号 ${id}` }, cookie, refreshedAt: Date.now() })
    setNeteaseCookie(cookie)
  }
  setSession("101")
  stubNeteaseFetch(() => {
    requesting.resolve()
    return pending.promise
  })
  const { result } = renderHook(() => ({ player: usePlayer(), card: useResourcePlayback("album") }), {
    wrapper: ({ children }) => <PlayerProvider resolveURL={resolveUrl}>{children}</PlayerProvider>,
  })
  let card: Promise<void> | undefined
  act(() => { card = result.current.card.play("631") })
  await requesting.promise
  await act(async () => {
    setSession("102")
    pending.resolve(Response.json({ code: 200, songs: [{ id: 43, name: "旧账号的曲目" }] }))
    await card
  })

  expect(result.current.player.queue).toEqual([])
  expect(resolveUrl).not.toHaveBeenCalled()
})
