// @vitest-environment node

import { isIP } from "node:net"

import { describe, expect, it, vi } from "vitest"

import type { Endpoint, EndpointInput } from "./endpoint"
import { handleNeteaseRequest } from "./gateway"

const origin = "https://local.example"
const path = "/song/detail"
const endpointUrl = `${origin}/api/netease${path}`

function fixture(status = 200, body: unknown = { code: 200 }) {
  const endpoint = vi.fn<Endpoint>(async () => ({
    status,
    body,
    cookies: ["MUSIC_U=upstream-token"],
  }))
  return { endpoint, routes: new Map([[path, endpoint]]) }
}

describe("Netease request gateway", () => {
  it("routes anonymous queries through the registered endpoint", async () => {
    const { endpoint, routes } = fixture()
    const response = await handleNeteaseRequest(new Request(`${endpointUrl}?ids=42`), path, routes)
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ code: 200 })
    expect(endpoint).toHaveBeenCalledWith(expect.objectContaining({
      params: { ids: "42" },
      cookie: undefined,
    }))
  })

  it("reads the session from the authenticated form and disables caching", async () => {
    const { endpoint, routes } = fixture(401, { code: 401, message: "expired" })
    const request = new Request(`${endpointUrl}?ids=42&cookie=MUSIC_U%3Dquery-token`, {
      method: "POST",
      headers: { Cookie: "MUSIC_U=ambient-token" },
      body: new URLSearchParams({ ids: "43", cookie: "MUSIC_U=explicit-token;os=pc;" }),
    })
    const response = await handleNeteaseRequest(request, path, routes)
    expect(endpoint).toHaveBeenCalledWith(expect.objectContaining({
      params: { ids: "43" },
      cookie: "MUSIC_U=explicit-token;os=pc;",
    }))
    expect(response.status).toBe(401)
    expect(response.headers.get("Cache-Control")).toBe("no-store")
    expect(response.headers.has("Set-Cookie")).toBe(false)
    expect(await response.json()).toEqual({ code: 401, message: "expired" })
  })

  it("passes multipart fields and files to the endpoint", async () => {
    const { endpoint, routes } = fixture()
    const body = new FormData()
    body.set("cookie", "MUSIC_U=session;")
    body.set("name", "fixture")
    body.set("file", new Blob(["file contents"], { type: "audio/mpeg" }), "test.mp3")
    await handleNeteaseRequest(new Request(endpointUrl, { method: "POST", body }), path, routes)
    const input = endpoint.mock.calls[0]![0]
    expect(input.cookie).toBe("MUSIC_U=session;")
    expect(input.params).toEqual({ name: "fixture" })
    expect(input.files.file?.name).toBe("test.mp3")
    expect(await input.files.file?.text()).toBe("file contents")
  })

  it("accepts JSON fields and filters forwarding options", async () => {
    const { endpoint, routes } = fixture()
    const request = new Request(`${endpointUrl}?host=bad.example&other=ok`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: [41, 42], crypto: "api", domain: "bad.example" }),
    })
    await handleNeteaseRequest(request, path, routes)
    expect(endpoint).toHaveBeenCalledWith(expect.objectContaining({
      params: { ids: "[41,42]", other: "ok" },
    }))
  })

  it("passes only validated real-IP options to the endpoint", async () => {
    const { endpoint, routes } = fixture()
    for (const query of [
      "realIP=2001%3Adb8%3A%3A1&randomCNIP=true",
      "realIP=bad.example&randomCNIP=true",
      "realIP=bad.example&randomCNIP=false",
    ]) {
      await handleNeteaseRequest(new Request(`${endpointUrl}?${query}`, {
        headers: { "X-Forwarded-For": "192.0.2.5" },
      }), path, routes)
    }
    expect(endpoint.mock.calls[0]?.[0]).toMatchObject({ clientIp: "2001:db8::1", params: {} })
    expect(isIP(endpoint.mock.calls[1]?.[0].clientIp ?? "")).toBe(4)
    expect(endpoint.mock.calls[2]?.[0].clientIp).toBeUndefined()
  })

  it("rejects unregistered paths and bad request data without calling upstream", async () => {
    const { endpoint, routes } = fixture()
    const request = new Request(endpointUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{",
    })
    const unknown = await handleNeteaseRequest(request, "/arbitrary/route", routes)
    const malformed = await handleNeteaseRequest(request, path, routes)
    expect(unknown.status).toBe(404)
    expect(malformed.status).toBe(400)
    expect(endpoint).not.toHaveBeenCalled()
  })

  it("propagates the deadline and returns a gateway timeout", async () => {
    const endpoint = vi.fn<Endpoint>((input: EndpointInput) => new Promise((_, reject) => {
      input.signal.addEventListener("abort", () => reject(input.signal.reason), { once: true })
    }))
    const routes = new Map([[path, endpoint]])
    const response = await handleNeteaseRequest(new Request(endpointUrl), path, routes, 10)
    expect(response.status).toBe(504)
    expect(await response.json()).toMatchObject({ code: 504 })
  })

  it("does not expose transport exceptions in responses", async () => {
    const endpoint = vi.fn<Endpoint>().mockRejectedValue(new Error("MUSIC_U=private-token"))
    const routes = new Map([[path, endpoint]])
    const response = await handleNeteaseRequest(new Request(endpointUrl), path, routes)
    expect(response.status).toBe(502)
    expect(await response.text()).not.toContain("private-token")
  })
})
