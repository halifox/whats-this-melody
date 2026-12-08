import { afterEach, expect, it, vi } from "vitest"
import { decodeQqHeader, encodeQqHeader, qqProxyHeaders } from "@/features/qq/protocol/bridge"
import { GET, POST } from "./route"

const origin = "https://player.example"

afterEach(() => vi.unstubAllGlobals())

it("forwards the browser-built body and protocol headers without evaluating the operation", async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response("upstream bytes", {
    status: 202,
    headers: { "Set-Cookie": "qqmusic_key=fixture; Path=/; HttpOnly", "Retry-After": "3" },
  }))
  vi.stubGlobal("fetch", fetch)
  const path = ["u.y.qq.com", "cgi-bin", "musicu.fcg"]
  const body = '{"comm":{},"req_0":{"module":"music.search.SearchCgiService","method":"DoSearchForQQMusicLite"}}'
  const request = new Request(`${origin}/api/qq-proxy/${path.join("/")}`, {
    method: "POST",
    body,
    headers: {
      Origin: origin,
      Cookie: "application=ignored",
      [qqProxyHeaders.request]: encodeQqHeader({ Cookie: "qqmusic_key=forwarded", Host: "incorrect.example", "Content-Type": "application/json" }),
      [qqProxyHeaders.query]: encodeQqHeader("?foo=a%20b"),
    },
  })

  const response = await POST(request, { params: Promise.resolve({ path }) })
  const [target, init] = fetch.mock.calls[0]
  expect(target).toBe("https://u.y.qq.com/cgi-bin/musicu.fcg?foo=a%20b")
  expect(await new Response(init?.body).text()).toBe(body)
  expect(new Headers(init?.headers).get("Cookie")).toBe("qqmusic_key=forwarded")
  expect(new Headers(init?.headers).get("Host")).toBeNull()
  expect(init?.redirect).toBe("manual")
  expect(response.headers.get(qqProxyHeaders.status)).toBe("202")
  expect(response.headers.get("Set-Cookie")).toBeNull()
  expect(decodeQqHeader(response.headers.get(qqProxyHeaders.cookies)!)).toEqual(["qqmusic_key=fixture; Path=/; HttpOnly"])
  expect(decodeQqHeader(response.headers.get(qqProxyHeaders.response)!)).toEqual({ "Retry-After": "3" })
  expect(await response.text()).toBe("upstream bytes")
})

it("keeps upstream redirects in the browser protocol and rejects unknown targets and cross-origin calls", async () => {
  const fetch = vi.fn(async () => new Response(null, { status: 302, headers: { Location: "https://graph.qq.com/oauth2.0/authorize" } }))
  vi.stubGlobal("fetch", fetch)
  const path = ["graph.qq.com", "oauth2.0", "login_jump"]
  const url = `${origin}/api/qq-proxy/${path.join("/")}`
  const context = { params: Promise.resolve({ path }) }
  const redirected = await GET(new Request(url), context)
  expect(redirected.status).toBe(200)
  expect(redirected.headers.get(qqProxyHeaders.status)).toBe("302")
  expect(redirected.headers.get("Location")).toBeNull()
  expect(redirected.headers.get(qqProxyHeaders.location)).toBe("https://graph.qq.com/oauth2.0/authorize")
  expect((await GET(new Request(url, { headers: { Origin: "https://foreign.example" } }), context)).status).toBe(403)
  expect((await GET(new Request(url), { params: Promise.resolve({ path: ["localhost", "private"] }) })).status).toBe(404)
  expect(fetch).toHaveBeenCalledTimes(1)
})
