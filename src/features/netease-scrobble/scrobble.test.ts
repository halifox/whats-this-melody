import { afterEach, describe, expect, it, vi } from "vitest"
import { createScrobbleTracker, scrobbleThreshold, submitScrobble, type ScrobblePlayback } from "./scrobble"

const first: ScrobblePlayback = {
  playbackId: 1, seekRevision: 0, status: "playing", position: 0, duration: 20, rate: 1,
  mode: "normal", current: { id: "42", title: "Test", artists: [], playlistId: "256", source: "netease" },
}

afterEach(() => vi.unstubAllGlobals())

describe("listening check-in", () => {
  it("uses the lower of the percentage and fixed thresholds", () => {
    expect(scrobbleThreshold(11, 50, 60)).toBe(6)
    expect(scrobbleThreshold(180, 50, 60)).toBe(60)
    expect(scrobbleThreshold(0, 50, 60)).toBe(60)
  })

  it("accumulates only moving playback time and scrobbles once per playback", async () => {
    const submit = vi.fn().mockResolvedValue(undefined)
    const tracker = createScrobbleTracker(submit)
    const config = { account: "acct", cookie: "test", ratio: 100, seconds: 4 }
    const sample = (ms: number, change: Partial<ScrobblePlayback>) => tracker.observe({ ...first, ...change }, config, ms)

    sample(0, {})
    sample(1000, { position: 1 })
    sample(2000, { position: 14, seekRevision: 1 })
    sample(3000, { position: 14, seekRevision: 1 }) // waiting for data
    sample(4000, { position: 15, seekRevision: 1 })
    sample(5000, { status: "paused", position: 15, seekRevision: 1 })
    sample(23000, { status: "playing", position: 15, seekRevision: 1 })
    sample(34000, { position: 16, seekRevision: 1 }) // suspended tab or background gap
    sample(35000, { position: 17, seekRevision: 1 })
    expect(submit).not.toHaveBeenCalled()
    sample(36000, { position: 18, seekRevision: 1 })
    await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1))
    expect(submit).toHaveBeenLastCalledWith({ id: "42", sourceid: "256", time: 4 }, "test", expect.any(AbortSignal))
    sample(37000, { position: 19, seekRevision: 1 })
    expect(submit).toHaveBeenCalledTimes(1)

    for (let position = 0; position <= 4; position++) sample(40000 + position * 1000, { playbackId: 2, position })
    await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(2))
  })

  it("resets on account change and excludes guests, FM, podcasts, non-playlist tracks and streaming", () => {
    const submit = vi.fn().mockResolvedValue(undefined)
    const tracker = createScrobbleTracker(submit)
    const config = { account: "acct", cookie: "test", ratio: 100, seconds: 2 }
    tracker.observe(first, config, 0)
    tracker.observe({ ...first, position: 1 }, config, 1000)
    tracker.observe({ ...first, position: 1 }, { ...config, account: "another" }, 1000)
    tracker.observe({ ...first, position: 2 }, { ...config, account: "another" }, 2000)
    const nonplaylist = { ...first.current!, playlistId: undefined }
    const podcast = { ...first.current!, commentType: 4 }
    const remote = { ...first.current!, source: "jellyfin" }
    for (const [sample, access] of [
      [first, null], [{ ...first, mode: "fm" }, config],
      [{ ...first, current: nonplaylist }, config], [{ ...first, current: podcast }, config],
      [{ ...first, current: remote }, config],
    ] as const) {
      tracker.observe(sample, access, 2000)
      tracker.observe({ ...sample, position: 4 }, access, 6000)
    }
    expect(submit).not.toHaveBeenCalled()
  })

  it("backs off and stops retrying after three failed attempts", async () => {
    const submit = vi.fn().mockRejectedValue(new Error("offline"))
    const tracker = createScrobbleTracker(submit)
    const config = { account: "acct", cookie: "test", ratio: 100, seconds: 1 }
    tracker.observe(first, config, 0)
    await tracker.observe({ ...first, position: 1 }, config, 1000)
    expect(submit).toHaveBeenCalledTimes(1)
    tracker.observe({ ...first, position: 2 }, config, 2000)
    expect(submit).toHaveBeenCalledTimes(1)
    await tracker.observe({ ...first, position: 3 }, config, 11000)
    expect(submit).toHaveBeenCalledTimes(2)
    await tracker.observe({ ...first, position: 4 }, config, 31000)
    expect(submit).toHaveBeenCalledTimes(3)
    tracker.observe({ ...first, position: 5 }, config, 71000)
    expect(submit).toHaveBeenCalledTimes(3)
  })
})

describe("check-in API", () => {
  it("uses the original endpoint and account credential and validates both response levels", async () => {
    vi.stubGlobal("location", new URL("https://music.example"))
    const fetch = vi.fn<(request: Request) => Promise<Response>>()
    vi.stubGlobal("fetch", fetch)
    const data = { id: "42", sourceid: "256", time: 50 }
    const controller = new AbortController()
    const { signal } = controller
    fetch.mockResolvedValueOnce(Response.json({ code: 200, details: { startplay: { code: 200 }, play: { code: 200 } } }))
    await expect(submitScrobble(data, "MUSIC_U=fixture", signal)).resolves.toBeUndefined()
    const request = new URL(fetch.mock.calls[0][0].url)
    expect(request.pathname).toMatch(/\/scrobble$/)
    expect(Object.fromEntries(request.searchParams)).toMatchObject({ id: "42", sourceid: "256", time: "50" })
    expect(request.searchParams.has("cookie")).toBe(false)
    expect(fetch.mock.calls[0][0].method).toBe("POST")
    expect(new URLSearchParams(await fetch.mock.calls[0][0].text()).get("cookie")).toBe("MUSIC_U=fixture")

    fetch.mockResolvedValueOnce(Response.json({ code: 200, details: { play: { code: 403 } } }))
    await expect(submitScrobble(data, "test", signal)).rejects.toThrow("听歌打卡失败")
    fetch.mockResolvedValueOnce(Response.json({ code: 403 }))
    await expect(submitScrobble(data, "test", signal)).rejects.toThrow("听歌打卡失败")
    controller.abort()
    await expect(submitScrobble(data, "test", signal)).rejects.toMatchObject({ name: "AbortError" })
    expect(fetch).toHaveBeenCalledTimes(3)
  })
})
