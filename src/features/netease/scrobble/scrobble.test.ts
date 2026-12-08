import { afterEach, describe, expect, it, vi } from "vitest"
import { readNeteaseCookie, stubNeteaseFetch } from "../../../../tests/support/netease-fetch"
import { createScrobbleTracker, scrobbleThreshold, submitScrobble, type ScrobblePlayback } from "./scrobble"
import { decodeXeapiRequest } from "../../../../tests/support/netease-xeapi"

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
    await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(2))
    const data = { id: "42", sourceid: "256", time: 4 }
    expect(submit).toHaveBeenNthCalledWith(1, "startplay", data, "test", expect.any(AbortSignal))
    expect(submit).toHaveBeenNthCalledWith(2, "play", data, "test", submit.mock.calls[0][3])
    sample(37000, { position: 19, seekRevision: 1 })
    expect(submit).toHaveBeenCalledTimes(2)

    for (let position = 0; position <= 4; position++) sample(40000 + position * 1000, { playbackId: 2, position })
    await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(4))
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
    expect(submit.mock.calls.map(([action]) => action)).toEqual(["startplay", "startplay", "startplay"])
  })

  it("gates play on startplay success and retries a rejected play without repeating startplay", async () => {
    vi.stubGlobal("location", new URL("https://music.example"))
    const actions: (string | null)[] = []
    const codes = [403, 200, 429, 200]
    stubNeteaseFetch(async (request: Request) => {
      const form = new URLSearchParams(await request.text())
      const logs = decodeXeapiRequest(form).get("logs")
      actions.push(JSON.parse(String(logs))[0].action)
      return Response.json({ code: codes.shift() })
    })
    const tracker = createScrobbleTracker()
    const config = { account: "acct", cookie: "test", ratio: 100, seconds: 1 }
    tracker.observe(first, config, 0)
    await tracker.observe({ ...first, position: 1 }, config, 1000)
    tracker.observe({ ...first, position: 2 }, config, 2000)
    expect(actions).toEqual(["startplay"])
    await tracker.observe({ ...first, position: 3 }, config, 11000)
    expect(actions).toEqual(["startplay", "startplay", "play"])
    await tracker.observe({ ...first, position: 4 }, config, 31000)
    expect(actions).toEqual(["startplay", "startplay", "play", "play"])
  })

  it("cancels the sequence when the playback session stops during startplay", async () => {
    const submit = vi.fn<() => Promise<void>>().mockImplementation(async () => { tracker.stop() })
    const tracker = createScrobbleTracker(submit)
    const config = { account: "acct", cookie: "test", ratio: 100, seconds: 1 }
    tracker.observe(first, config, 0)
    await tracker.observe({ ...first, position: 1 }, config, 1000)
    expect(submit).toHaveBeenCalledTimes(1)
  })

  it("aborts startplay when disabled and preserves listening progress for re-enabling", async () => {
    const submit = vi.fn<typeof submitScrobble>()
      .mockResolvedValue(undefined)
      .mockImplementationOnce((_action, _data, _cookie, signal) => new Promise((_, reject) => {
        signal.addEventListener("abort", () => reject(signal.reason), { once: true })
      }))
    const tracker = createScrobbleTracker(submit)
    const config = { account: "acct", cookie: "test", ratio: 100, seconds: 2 }
    tracker.observe(first, config, 0)
    const attempt = tracker.observe({ ...first, position: 2 }, config, 2000)
    tracker.observe({ ...first, position: 3 }, { ...config, enabled: false }, 3000)
    expect(submit.mock.calls[0][3].aborted).toBe(true)
    await attempt
    expect(submit.mock.calls.map(([action]) => action)).toEqual(["startplay"])

    tracker.observe({ ...first, position: 5 }, config, 5000)
    await tracker.observe({ ...first, position: 6 }, config, 6000)
    expect(submit.mock.calls.map(([action, data]) => [action, data.time])).toEqual([
      ["startplay", 2], ["startplay", 3], ["play", 3],
    ])
  })
})

describe("check-in API", () => {
  it("sends each stage as a form with the explicit account credential and validates its response", async () => {
    vi.stubGlobal("location", new URL("https://music.example"))
    const fetch = vi.fn<(request: Request) => Promise<Response>>()
    stubNeteaseFetch(fetch)
    const data = { id: "42", sourceid: "256", time: 50 }
    const controller = new AbortController()
    const { signal } = controller
    fetch.mockImplementation(async () => Response.json({ code: 200 }))
    for (const [index, action] of (["startplay", "play"] as const).entries()) {
      await expect(submitScrobble(action, data, "MUSIC_U=fixture", signal)).resolves.toBeUndefined()
      const [request] = fetch.mock.calls[index]
      const url = new URL(request.url)
      expect(url.pathname).toBe("/api/netease-proxy/xeapi/feedback/weblog")
      expect(url.searchParams.has("cookie")).toBe(false)
      expect(request.method).toBe("POST")
      expect(readNeteaseCookie(request)).toContain("MUSIC_U=fixture")
      expect(readNeteaseCookie(request)).toContain("os=android")
      const logs = decodeXeapiRequest(new URLSearchParams(await request.text())).get("logs")
      expect(JSON.parse(String(logs))).toMatchObject([{
        action, json: { id: "42", content: "id=256", ...(action === "play" && { time: "50" }) },
      }])
    }

    fetch.mockResolvedValueOnce(Response.json({ code: 403, msg: "听歌打卡失败" }))
    await expect(submitScrobble("startplay", data, "test", signal)).rejects.toMatchObject({
      status: 403, data: { code: 403, msg: "听歌打卡失败" },
    })
    controller.abort()
    await expect(submitScrobble("play", data, "test", signal)).rejects.toMatchObject({ name: "AbortError" })
    expect(fetch).toHaveBeenCalledTimes(3)
  })
})
