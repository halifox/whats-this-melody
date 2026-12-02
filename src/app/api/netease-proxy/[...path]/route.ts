import { Buffer } from "node:buffer"
import { isIP } from "node:net"

import { proxyHeaders, routePrefix, upstreamOrigin } from "@/lib/netease-protocol/bridge"
import { isNeteaseProxyPath } from "@/server/netease-proxy-paths"

export const runtime = "nodejs"

const maxBodyBytes = 1024 * 1024
const upstreamTimeoutMs = 14_000
const opaqueRequestHeaders = [
  "x-client-enc-state", "x-aeapi", "x-deviceid", "x-sdeviceid", "x-os",
  "x-osver", "x-appver", "x-buildver", "x-music-u",
]
const sessionCookie = /^(?:MUSIC_U|MUSIC_A|__csrf|NMTID)=/
const safeContentTypes = new Set([
  "application/json", "application/octet-stream", "application/x-www-form-urlencoded", "text/plain",
])
const bodylessStatuses = new Set([204, 205, 304])
const loopbackHosts = new Set(["localhost", "127.0.0.1", "[::1]"])
const responseHeaders = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
}

class BodyTooLarge extends Error {}

function failure(status: number, message: string, extraHeaders?: Record<string, string>) {
  return Response.json({ code: status, message }, {
    status,
    headers: { ...responseHeaders, [proxyHeaders.error]: "1", ...extraHeaders },
  })
}

async function readBody(request: Request, signal: AbortSignal) {
  signal.throwIfAborted()
  if (Number(request.headers.get("content-length")) > maxBodyBytes) {
    void request.body?.cancel().catch(() => {})
    throw new BodyTooLarge()
  }
  if (!request.body) return null

  const reader = request.body.getReader()
  const cancel = () => { void reader.cancel().catch(() => {}) }
  signal.addEventListener("abort", cancel, { once: true })
  let buffer = new Uint8Array(4096)
  let size = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      signal.throwIfAborted()
      if (done) return buffer.subarray(0, size)
      const nextSize = size + value.byteLength
      if (nextSize > maxBodyBytes) {
        cancel()
        throw new BodyTooLarge()
      }
      if (nextSize > buffer.byteLength) {
        const expanded = new Uint8Array(Math.max(nextSize, buffer.byteLength * 2))
        expanded.set(buffer)
        buffer = expanded
      }
      buffer.set(value, size)
      size = nextSize
    }
  } finally {
    signal.removeEventListener("abort", cancel)
    reader.releaseLock()
  }
}

function upstreamHeaders(request: Request) {
  const headers = new Headers()
  const { headers: incomingHeaders } = request
  const contentType = incomingHeaders.get("content-type")
  if (contentType) headers.set("Content-Type", contentType)

  const encodedCookie = incomingHeaders.get(proxyHeaders.cookie)
  if (encodedCookie) {
    const bytes = Buffer.from(encodedCookie, "base64url")
    if (bytes.toString("base64url") !== encodedCookie) throw new TypeError("Invalid cookie encoding")
    const cookie = new TextDecoder("utf-8", { fatal: true }).decode(bytes)
    // Provider cookie values are percent-encoded before they cross the relay.
    if (/[^\x20-\x7e]/.test(cookie)) throw new TypeError("Invalid cookie header")
    headers.set("Cookie", cookie)
  }

  const ua = incomingHeaders.get(proxyHeaders.userAgent)
  if (ua) headers.set("User-Agent", ua)
  const referer = incomingHeaders.get(proxyHeaders.referer)
  if (referer !== null) {
    if (referer !== upstreamOrigin) throw new TypeError("Invalid upstream Referer")
    headers.set("Referer", referer)
  }

  const ip = incomingHeaders.get(proxyHeaders.clientIp)
  if (ip && isIP(ip)) {
    headers.set("X-Real-IP", ip)
    headers.set("X-Forwarded-For", ip)
  }

  for (const name of opaqueRequestHeaders) {
    const value = incomingHeaders.get(name)
    if (value !== null) headers.set(name, value)
  }
  return headers
}

function relayResponse(upstream: Response) {
  const headers = new Headers(responseHeaders)
  const contentType = upstream.headers.get("content-type")
  const mime = contentType?.split(";", 1)[0]?.trim().toLowerCase()
  if (contentType && mime && safeContentTypes.has(mime)) headers.set("Content-Type", contentType)
  else headers.set("Content-Type", "application/octet-stream")

  // Workers support getAll specifically for Set-Cookie. Never split on commas in Expires.
  const upstreamHeaders = upstream.headers as Headers & { getAll?: (name: string) => string[] }
  const setCookies = upstreamHeaders.getSetCookie?.() ?? upstreamHeaders.getAll?.("Set-Cookie") ?? []
  const cookies = setCookies.filter((cookie) => sessionCookie.test(cookie))
  if (cookies.length) headers.set(proxyHeaders.setCookie, Buffer.from(JSON.stringify(cookies)).toString("base64url"))

  return new Response(bodylessStatuses.has(upstream.status) ? null : upstream.body, {
    status: upstream.status,
    headers,
  })
}

function isSameOrigin(request: Request, url: URL) {
  const origin = request.headers.get("origin")
  const fetchSite = request.headers.get("sec-fetch-site")
  if (fetchSite !== null && fetchSite !== "same-origin") return false
  if (origin === null || origin === url.origin) return true
  if (fetchSite !== "same-origin") return false

  // OpenNext can reconstruct the URL with a different hostname from the browser's.
  // Fetch Metadata is set by the browser, so it can confirm these same-origin requests.
  let caller: URL
  try {
    caller = new URL(origin)
  } catch {
    return false
  }
  if (caller.origin !== origin || caller.protocol !== url.protocol) return false
  if (caller.host === request.headers.get("host")) return true

  // Local Wrangler can report localhost when the browser called the loopback IP.
  return url.protocol === "http:" && url.port === caller.port
    && loopbackHosts.has(url.hostname) && loopbackHosts.has(caller.hostname)
}

export async function POST(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
  if (request.method !== "POST") return failure(405, "此网易云音乐代理需要使用 POST", { Allow: "POST" })

  const url = new URL(request.url)
  if (!isSameOrigin(request, url)) return failure(403, "只允许同源请求")

  const { path } = await params
  const upstreamPath = `/${path.join("/")}`
  if (url.search || url.pathname !== routePrefix + upstreamPath || !isNeteaseProxyPath(upstreamPath)) {
    return failure(404, "网易云音乐接口不存在")
  }

  let headers: Headers
  try {
    headers = upstreamHeaders(request)
  } catch {
    return failure(400, "网易云音乐请求头无效")
  }

  const deadline = AbortSignal.timeout(upstreamTimeoutMs)
  const signal = AbortSignal.any([request.signal, deadline])
  try {
    const body = await readBody(request, signal)
    const upstream = await fetch(upstreamOrigin + upstreamPath, {
      method: "POST",
      headers,
      body,
      cache: "no-store",
      redirect: "manual",
      signal,
    })
    return relayResponse(upstream)
  } catch (error) {
    if (request.signal.aborted) return failure(499, "网易云音乐请求已取消")
    if (deadline.aborted) return failure(504, "网易云音乐请求超时")
    if (error instanceof BodyTooLarge) return failure(413, "网易云音乐请求体过大")
    return failure(502, "网易云音乐服务暂时无法访问")
  }
}
