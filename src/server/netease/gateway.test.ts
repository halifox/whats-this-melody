// @vitest-environment node

import { isIP } from "node:net"

import { beforeEach, describe, expect, it, vi } from "vitest"

import { axiosRejection, axiosReply, callRoute, upstream } from "./route-test-fixtures"

const origin = "https://local.example"
const songPath = "/song/detail"
const endpointUrl = `${origin}/api/netease${songPath}`

function call(request: Request, path = songPath) {
  return callRoute(request, path)
}

function streamingRequest(
  body: ReadableStream<Uint8Array>,
  headers: Record<string, string> = {},
  signal?: AbortSignal,
) {
  const init: RequestInit & { duplex: "half" } = {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", ...headers },
    body,
    signal,
    duplex: "half",
  }
  return new Request(endpointUrl, init)
}

beforeEach(() => {
  upstream.mockReset().mockResolvedValue(axiosReply({ code: 200 }))
})

describe("Netease request gateway", () => {
  it("routes anonymous queries through the registered interceptor", async () => {
    const response = await call(new Request(`${endpointUrl}?ids=42`))
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ code: 200 })
    expect(upstream).toHaveBeenCalledWith("/api/v3/song/detail", { c: '[{"id":42}]' }, {
      signal: expect.any(AbortSignal),
      neteaseProtocol: { protocol: "weapi", cookie: undefined, clientIp: undefined },
    })
  })

  it("uses the explicit session and disables caching on upstream errors", async () => {
    upstream.mockRejectedValueOnce(axiosRejection({ code: 401, message: "expired" }, 401, ["MUSIC_U=private"]))
    const response = await call(new Request(`${endpointUrl}?ids=42&cookie=MUSIC_U%3Dquery-token`, {
      method: "POST",
      headers: { Cookie: "MUSIC_U=ambient-token" },
      body: new URLSearchParams({ ids: "43", cookie: "MUSIC_U=explicit-token;os=pc;" }),
    }))
    expect(upstream).toHaveBeenCalledWith("/api/v3/song/detail", { c: '[{"id":43}]' }, {
      signal: expect.any(AbortSignal),
      neteaseProtocol: { protocol: "weapi", cookie: "MUSIC_U=explicit-token;os=pc;", clientIp: undefined },
    })
    expect(response.status).toBe(401)
    expect(response.headers.get("Cache-Control")).toBe("no-store")
    expect(response.headers.has("Set-Cookie")).toBe(false)
    expect(await response.json()).toEqual({ code: 401, message: "expired" })
  })

  it("reads multipart fields without forwarding files", async () => {
    const body = new FormData()
    body.set("cookie", "MUSIC_U=session;")
    body.set("ids", "42")
    body.set("file", new Blob(["file contents"], { type: "audio/mpeg" }), "test.mp3")
    await call(new Request(endpointUrl, { method: "POST", body }))
    expect(upstream).toHaveBeenCalledWith("/api/v3/song/detail", { c: '[{"id":42}]' }, {
      signal: expect.any(AbortSignal),
      neteaseProtocol: { protocol: "weapi", cookie: "MUSIC_U=session;", clientIp: undefined },
    })
  })

  it("reads JSON fields without accepting provider overrides", async () => {
    const request = new Request(`${endpointUrl}?host=bad.example&ids=41`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ids: 42, crypto: "api", domain: "bad.example", url: "/api/cloud/import", encryptResponse: true,
      }),
    })
    expect((await call(request)).status).toBe(200)
    expect(upstream).toHaveBeenCalledWith("/api/v3/song/detail", { c: '[{"id":42}]' }, {
      signal: expect.any(AbortSignal),
      neteaseProtocol: { protocol: "weapi", cookie: undefined, clientIp: undefined },
    })
  })

  it("forwards only validated real-IP options", async () => {
    for (const query of [
      "realIP=2001%3Adb8%3A%3A1&randomCNIP=true",
      "realIP=bad.example&randomCNIP=true",
      "realIP=bad.example&randomCNIP=false",
    ]) {
      await call(new Request(`${endpointUrl}?ids=42&${query}`, {
        headers: { "X-Forwarded-For": "192.0.2.5" },
      }))
    }
    expect(upstream.mock.calls[0]?.[2].neteaseProtocol?.clientIp).toBe("2001:db8::1")
    expect(isIP(upstream.mock.calls[1]?.[2].neteaseProtocol?.clientIp ?? "")).toBe(4)
    expect(upstream.mock.calls[2]?.[2].neteaseProtocol?.clientIp).toBeUndefined()
  })

  it("rejects unregistered routes and malformed bodies before reaching the adapter", async () => {
    const unknown = await call(new Request(endpointUrl), "/arbitrary/route")
    const malformed = await call(new Request(endpointUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{",
    }))
    expect(unknown.status).toBe(404)
    expect(malformed.status).toBe(400)
    expect(upstream).not.toHaveBeenCalled()
  })

  it.each(["/cloud/import/check", "/cloud/import", "/scrobble"])("requires POST for %s", async (postPath) => {
    const url = `${origin}/api/netease${postPath}`
    const response = await call(new Request(url), postPath)
    expect(response.status).toBe(405)
    expect(response.headers.get("Allow")).toBe("POST")
    expect(response.headers.get("Cache-Control")).toBe("no-store")
    expect(upstream).not.toHaveBeenCalled()
  })

  it.each([
    ["/login/qr/check", "key"],
    ["/captcha/sent", "phone"],
    ["/captcha/verify", "captcha"],
    ["/login/cellphone", "password"],
    ["/login/cellphone", "md5_password"],
    ["/login/cellphone", "sca"],
  ])("accepts %s %s only in the request body", async (loginPath, field) => {
    const url = `${origin}/api/netease${loginPath}`
    const invalid = await call(new Request(`${url}?${field}=private-value`), loginPath)
    expect(invalid.status).toBe(400)
    expect(await invalid.text()).not.toContain("private-value")
    expect(upstream).not.toHaveBeenCalled()

    const request = new Request(url, {
      method: "POST",
      body: new URLSearchParams({ captcha: "fixture", [field]: "private-value" }),
    })
    expect((await call(request, loginPath)).status).toBe(200)
    expect(upstream).toHaveBeenCalledOnce()
  })

  it("rejects a declared oversized request without reading it", async () => {
    const pull = vi.fn()
    const cancel = vi.fn()
    const stream = new ReadableStream({ pull, cancel }, { highWaterMark: 0 })
    const response = await call(streamingRequest(stream, { "Content-Length": "1048577" }))
    expect(response.status).toBe(413)
    expect(pull).not.toHaveBeenCalled()
    expect(cancel).toHaveBeenCalledOnce()
    expect(upstream).not.toHaveBeenCalled()
  })

  it("cancels a chunked request as soon as it exceeds the body limit", async () => {
    const cancel = vi.fn()
    const stream = new ReadableStream({
      pull(controller) {
        controller.enqueue(new Uint8Array(600_000))
      },
      cancel,
    })
    expect((await call(streamingRequest(stream))).status).toBe(413)
    expect(cancel).toHaveBeenCalledOnce()
    expect(upstream).not.toHaveBeenCalled()
  })

  it("cancels an unfinished request body at the deadline", async () => {
    const deadline = new AbortController()
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(deadline.signal)
    const cancel = vi.fn()
    const stream = new ReadableStream({
      pull() {
        deadline.abort(new DOMException("Timeout", "TimeoutError"))
      },
      cancel,
    }, { highWaterMark: 0 })
    try {
      expect((await call(streamingRequest(stream))).status).toBe(504)
      expect(cancel).toHaveBeenCalledOnce()
      expect(upstream).not.toHaveBeenCalled()
    } finally {
      timeout.mockRestore()
    }
  })

  it("cancels an unfinished request body when the caller aborts", async () => {
    const controller = new AbortController()
    const cancel = vi.fn()
    const stream = new ReadableStream({
      pull() {
        controller.abort("client disconnected")
      },
      cancel,
    }, { highWaterMark: 0 })
    const response = await call(streamingRequest(stream, {}, controller.signal))
    expect(response.status).toBe(499)
    expect(cancel).toHaveBeenCalledOnce()
    expect(upstream).not.toHaveBeenCalled()
  })

  it.each([false, true])("propagates deadlines with playlist retry set to %s", async (retry) => {
    const deadline = new AbortController()
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(deadline.signal)
    if (retry) upstream.mockRejectedValueOnce(axiosRejection({ code: 512 }, 512))
    upstream.mockImplementationOnce(async (_path, _data, { signal }) => {
      deadline.abort(new DOMException("Timeout", "TimeoutError"))
      expect(signal?.aborted).toBe(true)
      throw new Error("upstream adapted cancellation")
    })
    const path = retry ? "/playlist/tracks" : songPath
    const url = `${origin}/api/netease${path}?ids=42&op=add&pid=1&tracks=4`
    try {
      const response = await call(new Request(url), path)
      expect(response.status).toBe(504)
      expect(await response.json()).toMatchObject({ code: 504 })
      expect(upstream).toHaveBeenCalledTimes(retry ? 2 : 1)
    } finally {
      timeout.mockRestore()
    }
  })

  it("keeps transport exception details private", async () => {
    upstream.mockRejectedValueOnce(new Error("MUSIC_U=private-token"))
    const response = await call(new Request(`${endpointUrl}?ids=42`))
    expect(response.status).toBe(502)
    expect(await response.text()).not.toContain("private-token")
  })
})
