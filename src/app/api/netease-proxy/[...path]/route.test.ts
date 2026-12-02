import { Buffer } from "node:buffer"

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"

import { POST } from "./route"

const origin = "https://player.example"
const routeBase = `${origin}/api/netease-proxy`
const searchPath = "/eapi/cloudsearch/pc"
const playerPath = "/xeapi/song/enhance/player/url/v1"
const upstream = "https://interface3.music.163.com"
const upstreamFetch = vi.fn<typeof fetch>()

function relay(
  path = searchPath,
  init: RequestInit & { duplex?: "half" } = {},
  segments = path.slice(1).split("/"),
) {
  return POST(new Request(routeBase + path, { method: "POST", ...init }), {
    params: Promise.resolve({ path: segments }),
  })
}

beforeEach(() => {
  upstreamFetch.mockReset()
  vi.stubGlobal("fetch", upstreamFetch)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe("NetEase wire relay", () => {
  it("preserves upstream status and streams the original response bytes", async () => {
    const requestBody = Uint8Array.of(0, 255, 42)
    const responseBody = Uint8Array.of(17, 200, 0)
    const rawResponse = new Response(responseBody, {
      status: 429,
      headers: {
        "Content-Type": "application/octet-stream",
        "Cache-Control": "public, max-age=999",
        "X-Netease-Proxy-Error": "1",
      },
    })
    upstreamFetch.mockResolvedValueOnce(rawResponse)

    const response = await relay(searchPath, {
      body: requestBody,
      headers: { "Content-Type": "application/octet-stream", Origin: origin, "Sec-Fetch-Site": "same-origin" },
    })

    expect(upstreamFetch).toHaveBeenCalledExactlyOnceWith(upstream + searchPath, expect.objectContaining({
      method: "POST",
      body: requestBody,
      cache: "no-store",
      redirect: "manual",
      signal: expect.any(AbortSignal),
    }))
    expect(response.status).toBe(429)
    expect(response.body).toBe(rawResponse.body)
    expect(response.headers.get("cache-control")).toBe("no-store")
    expect(response.headers.get("content-type")).toBe("application/octet-stream")
    expect(response.headers.get("x-netease-proxy-error")).toBeNull()
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(responseBody)
  })

  it("keeps provider credentials separate from browser cookies and preserves multiple cookie values", async () => {
    const cookie = "MUSIC_U=provider; deviceId=abc"
    const setCookies = [
      "MUSIC_U=rotated; Expires=Wed, 21 Oct 2030 07:28:00 GMT; HttpOnly",
      "__csrf=token; Secure",
      "MUSIC_A=guest; Path=/",
    ]
    const headers = new Headers({ "Content-Type": "application/json", "X-Debug": "private" })
    for (const value of [...setCookies, "unrelated=discard; Path=/"]) headers.append("Set-Cookie", value)
    upstreamFetch.mockResolvedValueOnce(new Response("{}", { headers }))

    const response = await relay(playerPath, {
      headers: {
        Cookie: "app-session=private",
        Authorization: "Bearer local",
        Referer: origin,
        "User-Agent": "browser",
        "X-Netease-Cookie": Buffer.from(cookie).toString("base64url"),
        "X-Netease-User-Agent": "provider agent",
        "X-Netease-Client-Ip": "116.1.2.3",
        "X-Real-IP": "1.2.3.4",
        "X-Forwarded-For": "1.2.3.4",
        "X-Client-Enc-State": "ENCRYPTED",
        "X-Aeapi": "true",
        "X-Deviceid": "device",
        "X-Sdeviceid": "subdevice",
        "X-Os": "android",
        "X-Osver": "16",
        "X-Appver": "9.5.61",
        "X-Buildver": "123",
        "X-Music-U": "provider",
        "X-Debug": "private",
      },
    })

    const [, { headers: forwarded } = {}] = upstreamFetch.mock.calls[0]
    expect(Object.fromEntries(new Headers(forwarded))).toEqual({
      cookie,
      "user-agent": "provider agent",
      "x-real-ip": "116.1.2.3",
      "x-forwarded-for": "116.1.2.3",
      "x-client-enc-state": "ENCRYPTED",
      "x-aeapi": "true",
      "x-deviceid": "device",
      "x-sdeviceid": "subdevice",
      "x-os": "android",
      "x-osver": "16",
      "x-appver": "9.5.61",
      "x-buildver": "123",
      "x-music-u": "provider",
    })
    expect(response.headers.get("set-cookie")).toBeNull()
    expect(response.headers.get("x-debug")).toBeNull()
    expect(JSON.parse(Buffer.from(response.headers.get("x-netease-set-cookie")!, "base64url").toString())).toEqual(setCookies)
  })

  it("relays the supplied provider Referer and strips redirects and executable media types", async () => {
    upstreamFetch.mockResolvedValueOnce(new Response("<html>Redirect</html>", {
      status: 302,
      headers: { Location: "https://outside.example", "Content-Type": "text/html" },
    }))
    const response = await relay("/weapi/w/login/cellphone", {
      headers: {
        Referer: "https://outside.example",
        "X-Netease-Referer": upstream,
        "X-Netease-Client-Ip": "a hostname",
        "X-Os": "android",
      },
    })

    const [, { headers } = {}] = upstreamFetch.mock.calls[0]
    expect(Object.fromEntries(new Headers(headers))).toEqual({ referer: upstream, "x-os": "android" })
    expect(response.status).toBe(302)
    expect(response.headers.get("location")).toBeNull()
    expect(response.headers.get("content-type")).toBe("application/octet-stream")
    expect(response.headers.get("x-content-type-options")).toBe("nosniff")
    expect(await response.text()).toBe("<html>Redirect</html>")
  })

  it.each([
    "/weapi/v1/user/detail/123",
    "/weapi/v1/album/123",
    "/weapi/artist/albums/123",
    "/weapi/v1/resource/hotcomments/R_VI_62_abcdef-123",
    "/eapi/playlist/subscribe",
    "/eapi/playlist/unsubscribe",
    "/api/gorilla/anti/crawler/security/key/get",
    "/xeapi/register/anonimous",
  ])("relays the supported path %s", async (path) => {
    upstreamFetch.mockResolvedValueOnce(new Response(null, { status: 204 }))
    const response = await relay(path)
    expect(upstreamFetch.mock.calls[0]?.[0]).toBe(upstream + path)
    expect(response.status).toBe(204)
    expect(response.body).toBeNull()
  })

  it.each([
    "//outside.example/eapi/cloudsearch/pc",
    "/eapi/cloudsearch/pc?host=outside.example",
    "/eapi/cloudsearch/%70c",
    "/weapi/v1/user/detail/me",
    "/weapi/v1/resource/hotcomments/unknown_123",
    "/weapi/v1/resource/hotcomments/undefined123",
    "/weapi/v1/resource/hotcomments/R_SO_4_%2fexample",
    "/api/linux/forward",
    "/weapi/cloudsearch/pc",
  ])("rejects the unlisted path %s without calling the provider", async (path) => {
    expect((await relay(path)).status).toBe(404)
    expect(upstreamFetch).not.toHaveBeenCalled()
  })

  it("does not add a Referer when the caller omits the bridge header", async () => {
    upstreamFetch.mockResolvedValueOnce(new Response("{}"))
    await relay("/weapi/w/login/cellphone", { headers: { Referer: origin } })
    const [, { headers } = {}] = upstreamFetch.mock.calls[0]
    expect(new Headers(headers).get("referer")).toBeNull()
  })

  it("rejects invalid methods, foreign browser requests and malformed bridge headers", async () => {
    const methodError = await relay(searchPath, { method: "GET" })
    expect(methodError.status).toBe(405)
    expect(methodError.headers.get("allow")).toBe("POST")
    expect((await relay(searchPath, { headers: { Origin: "https://outside.example" } })).status).toBe(403)
    expect((await relay(searchPath, { headers: { "Sec-Fetch-Site": "same-site" } })).status).toBe(403)
    expect((await relay(searchPath, { headers: {
      Origin: "https://outside.example", Host: "player.example", "Sec-Fetch-Site": "same-origin",
    } })).status).toBe(403)
    const invalidCookie = Buffer.from("MUSIC_U=test\r\nX-Header: value").toString("base64url")
    expect((await relay(searchPath, { headers: { "X-Netease-Cookie": invalidCookie } })).status).toBe(400)
    expect((await relay(searchPath, { headers: { "X-Netease-Referer": "https://outside.example" } })).status).toBe(400)
    expect(upstreamFetch).not.toHaveBeenCalled()
  })

  it("accepts browser same-origin requests when OpenNext reconstructs the request hostname", async () => {
    upstreamFetch.mockResolvedValue(new Response(null, { status: 204 }))
    const params = Promise.resolve({ path: searchPath.slice(1).split("/") })
    const workerUrl = "http://localhost:16818/api/netease-proxy" + searchPath
    const browserOrigin = "http://127.0.0.1:16818"
    const loopbackRequest = (origin: string, fetchSite?: string) => POST(new Request(workerUrl, {
      method: "POST",
      headers: {
        Origin: origin,
        Host: "localhost:16818",
        ...(fetchSite ? { "Sec-Fetch-Site": fetchSite } : {}),
      },
    }), { params })

    expect((await loopbackRequest(browserOrigin, "same-origin")).status).toBe(204)
    expect((await loopbackRequest(browserOrigin, "cross-site")).status).toBe(403)
    expect((await loopbackRequest(browserOrigin)).status).toBe(403)
    expect((await loopbackRequest("http://127.0.0.1:16819", "same-origin")).status).toBe(403)
    expect((await relay(searchPath, { headers: {
      Origin: "https://player-alias.example", Host: "player-alias.example", "Sec-Fetch-Site": "same-origin",
    } })).status).toBe(204)
    expect(upstreamFetch).toHaveBeenCalledTimes(2)
  })

  it("caps request bodies with and without a declared length", async () => {
    const max = 1024 * 1024
    const oversized = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(max))
        controller.enqueue(Uint8Array.of(0))
        controller.close()
      },
    })
    expect((await relay(searchPath, { body: oversized, duplex: "half" })).status).toBe(413)
    expect((await relay(searchPath, { headers: { "Content-Length": String(max + 1) } })).status).toBe(413)
    expect(upstreamFetch).not.toHaveBeenCalled()

    upstreamFetch.mockResolvedValueOnce(new Response(null, { status: 204 }))
    expect((await relay(searchPath, { body: new Uint8Array(max), headers: { "Content-Length": String(max) } })).status).toBe(204)
  })

  it("passes cancellation to the provider and returns a no-store cancellation response", async () => {
    let pending: Promise<Response> | undefined
    const controller = new AbortController()
    await new Promise<void>((whenStarted) => {
      upstreamFetch.mockImplementationOnce((_, init) => new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true })
        whenStarted()
      }))
      pending = relay(searchPath, { signal: controller.signal })
    })
    controller.abort()
    const response = await pending
    expect(response?.status).toBe(499)
    expect(response?.headers.get("cache-control")).toBe("no-store")
  })

  it("returns an unavailable response on a provider connection error", async () => {
    upstreamFetch.mockRejectedValueOnce(new Error("private upstream network error"))
    const response = await relay()
    expect(response.status).toBe(502)
    expect(response.headers.get("x-netease-proxy-error")).toBe("1")
    expect(await response.text()).not.toContain("private upstream network error")
  })
})
