// @vitest-environment node

import { isIP } from "node:net"

import { describe, expect, it, vi } from "vitest"

import type { RequestEndpoint } from "./endpoint"
import { handleNeteaseRequest as handleRequest } from "./gateway"

const origin = "https://local.example"
const path = "/song/detail"
const endpointUrl = `${origin}/api/netease${path}`

function handleNeteaseRequest(request: Request, path: string, endpoint: RequestEndpoint | undefined, timeout?: number) {
  return handleRequest(request, path, endpoint, async () => {
    throw new Error("Unexpected dispatch")
  }, timeout)
}

function fixture(status = 200, body: unknown = { code: 200 }) {
  const endpoint = vi.fn<RequestEndpoint>(() => ({
    status,
    body,
  }))
  return { endpoint }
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

describe("Netease request gateway", () => {
  it("routes anonymous queries through the registered endpoint", async () => {
    const { endpoint } = fixture()
    const response = await handleNeteaseRequest(new Request(`${endpointUrl}?ids=42`), path, endpoint)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ code: 200 })
    expect(endpoint).toHaveBeenCalledWith(expect.objectContaining({
      params: { ids: "42" },
      cookie: undefined,
    }))
  })

  it("reads the session from the authenticated form and disables caching", async () => {
    const { endpoint } = fixture(401, { code: 401, message: "expired" })
    const request = new Request(`${endpointUrl}?ids=42&cookie=MUSIC_U%3Dquery-token`, {
      method: "POST",
      headers: { Cookie: "MUSIC_U=ambient-token" },
      body: new URLSearchParams({ ids: "43", cookie: "MUSIC_U=explicit-token;os=pc;" }),
    })
    const response = await handleNeteaseRequest(request, path, endpoint)
    expect(endpoint).toHaveBeenCalledWith(expect.objectContaining({
      params: { ids: "43" },
      cookie: "MUSIC_U=explicit-token;os=pc;",
    }))
    expect(response.status).toBe(401)
    expect(response.headers.get("Cache-Control")).toBe("no-store")
    expect(await response.json()).toEqual({ code: 401, message: "expired" })
  })

  it("passes multipart fields and files to the endpoint", async () => {
    const { endpoint } = fixture()
    const body = new FormData()
    body.set("cookie", "MUSIC_U=session;")
    body.set("name", "fixture")
    body.set("file", new Blob(["file contents"], { type: "audio/mpeg" }), "test.mp3")
    await handleNeteaseRequest(new Request(endpointUrl, { method: "POST", body }), path, endpoint)
    const input = endpoint.mock.calls[0]![0]
    expect(input.cookie).toBe("MUSIC_U=session;")
    expect(input.params).toEqual({ name: "fixture" })
    expect(input.files.file?.name).toBe("test.mp3")
    expect(await input.files.file?.text()).toBe("file contents")
  })

  it("accepts JSON fields and filters forwarding options", async () => {
    const { endpoint } = fixture()
    const request = new Request(`${endpointUrl}?host=bad.example&other=ok`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: [41, 42], crypto: "api", domain: "bad.example" }),
    })
    await handleNeteaseRequest(request, path, endpoint)
    expect(endpoint).toHaveBeenCalledWith(expect.objectContaining({
      params: { ids: "[41,42]", other: "ok" },
    }))
  })

  it("passes only validated real-IP options to the endpoint", async () => {
    const { endpoint } = fixture()
    for (const query of [
      "realIP=2001%3Adb8%3A%3A1&randomCNIP=true",
      "realIP=bad.example&randomCNIP=true",
      "realIP=bad.example&randomCNIP=false",
    ]) {
      await handleNeteaseRequest(new Request(`${endpointUrl}?${query}`, {
        headers: { "X-Forwarded-For": "192.0.2.5" },
      }), path, endpoint)
    }
    expect(endpoint.mock.calls[0]?.[0]).toMatchObject({ clientIp: "2001:db8::1", params: {} })
    expect(isIP(endpoint.mock.calls[1]?.[0].clientIp ?? "")).toBe(4)
    expect(endpoint.mock.calls[2]?.[0].clientIp).toBeUndefined()
  })

  it("rejects unregistered paths and bad request data without calling upstream", async () => {
    const { endpoint } = fixture()
    const request = new Request(endpointUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{",
    })
    const unknown = await handleNeteaseRequest(request, "/arbitrary/route", undefined)
    const malformed = await handleNeteaseRequest(request, path, endpoint)
    expect(unknown.status).toBe(404)
    expect(malformed.status).toBe(400)
    expect(endpoint).not.toHaveBeenCalled()
  })

  it.each(["/cloud/import/check", "/cloud/import", "/scrobble"])("requires POST for %s", async (postPath) => {
    const { endpoint } = fixture()
    const url = `${origin}/api/netease${postPath}`
    const invalid = await handleNeteaseRequest(new Request(url), postPath, endpoint)
    expect(invalid.status).toBe(405)
    expect(invalid.headers.get("Allow")).toBe("POST")
    expect(invalid.headers.get("Cache-Control")).toBe("no-store")
    expect(endpoint).not.toHaveBeenCalled()

    const valid = await handleNeteaseRequest(
      new Request(url, { method: "POST", body: new URLSearchParams({ id: "42" }) }),
      postPath,
      endpoint,
    )
    expect(valid.status).toBe(200)
    expect(endpoint).toHaveBeenCalledWith(expect.objectContaining({ params: { id: "42" } }))
  })

  it.each([
    ["/login/qr/check", "key"],
    ["/captcha/sent", "phone"],
    ["/captcha/verify", "captcha"],
    ["/login/cellphone", "password"],
    ["/login/cellphone", "md5_password"],
    ["/login/cellphone", "sca"],
  ])("accepts %s %s only in the request body", async (loginPath, field) => {
    const { endpoint } = fixture()
    const url = `${origin}/api/netease${loginPath}`
    const invalid = await handleNeteaseRequest(new Request(`${url}?${field}=private-value`), loginPath, endpoint)
    expect(invalid.status).toBe(400)
    expect(await invalid.text()).not.toContain("private-value")
    expect(endpoint).not.toHaveBeenCalled()

    const request = new Request(url, {
      method: "POST",
      body: new URLSearchParams({ [field]: "private-value" }),
    })
    const valid = await handleNeteaseRequest(request, loginPath, endpoint)
    expect(valid.status).toBe(200)
    expect(endpoint).toHaveBeenCalledWith(expect.objectContaining({
      params: { [field]: "private-value" },
    }))
  })

  it("rejects a declared oversized request without reading it", async () => {
    const { endpoint } = fixture()
    const pull = vi.fn()
    const cancel = vi.fn()
    const stream = new ReadableStream({ pull, cancel }, { highWaterMark: 0 })
    const response = await handleNeteaseRequest(streamingRequest(stream, {
      "Content-Length": "1048577",
    }), path, endpoint)
    expect(response.status).toBe(413)
    expect(pull).not.toHaveBeenCalled()
    expect(cancel).toHaveBeenCalledOnce()
    expect(endpoint).not.toHaveBeenCalled()
  })

  it("cancels a chunked request as soon as it exceeds the body limit", async () => {
    const { endpoint } = fixture()
    const cancel = vi.fn()
    const stream = new ReadableStream({
      pull(controller) {
        controller.enqueue(new Uint8Array(600_000))
      },
      cancel,
    })
    const response = await handleNeteaseRequest(streamingRequest(stream), path, endpoint)
    expect(response.status).toBe(413)
    expect(cancel).toHaveBeenCalledOnce()
    expect(endpoint).not.toHaveBeenCalled()
  })

  it("cancels an unfinished request body at the deadline", async () => {
    const { endpoint } = fixture()
    const cancel = vi.fn()
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("ids="))
      },
      cancel,
    })
    const response = await handleNeteaseRequest(streamingRequest(stream), path, endpoint, 10)
    expect(response.status).toBe(504)
    expect(cancel).toHaveBeenCalledOnce()
    expect(endpoint).not.toHaveBeenCalled()
  })

  it("cancels an unfinished request body when the caller aborts", async () => {
    const { endpoint } = fixture()
    const controller = new AbortController()
    const cancel = vi.fn()
    const stream = new ReadableStream({ cancel })
    const pending = handleNeteaseRequest(streamingRequest(stream, {}, controller.signal), path, endpoint)
    controller.abort()
    const response = await pending
    expect(response.status).toBe(499)
    expect(cancel).toHaveBeenCalledOnce()
    expect(endpoint).not.toHaveBeenCalled()
  })

  it("propagates the deadline and returns a gateway timeout", async () => {
    const endpoint: RequestEndpoint = () => ({ path: "/api/song/detail", data: {} })
    const response = await handleRequest(new Request(endpointUrl), path, endpoint, (_upstream, { signal }) => {
      return new Promise((_, reject) => {
        signal.addEventListener("abort", () => reject(signal.reason), { once: true })
      })
    }, 10)
    expect(response.status).toBe(504)
    expect(await response.json()).toMatchObject({ code: 504 })
  })

  it("does not expose transport exceptions in responses", async () => {
    const endpoint: RequestEndpoint = () => ({ path: "/api/song/detail", data: {} })
    const response = await handleRequest(new Request(endpointUrl), path, endpoint, async () => {
      throw new Error("MUSIC_U=private-token")
    })
    expect(response.status).toBe(502)
    expect(await response.text()).not.toContain("private-token")
  })
})
