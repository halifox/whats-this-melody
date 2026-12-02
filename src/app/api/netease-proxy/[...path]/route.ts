import { Buffer } from "node:buffer"
import { isIP } from "node:net"

import { proxyHeaders, routePrefix, upstreamOrigin } from "@/lib/netease-protocol/bridge"
import { isNeteaseProxyPath } from "@/server/netease-proxy-paths"

export const runtime = "nodejs"

const upstreamTimeoutMs = 14_000
const passthroughRequestHeaders = [
  "x-client-enc-state", "x-aeapi", "x-deviceid", "x-sdeviceid", "x-os",
  "x-osver", "x-appver", "x-buildver", "x-music-u",
]
const sessionCookie = /^(?:MUSIC_U|MUSIC_A|__csrf|NMTID)=/
const safeContentTypes = new Set([
  "application/json", "application/octet-stream", "application/x-www-form-urlencoded", "text/plain",
])
const responseHeaders = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
}

function failure(status: number, message: string) {
  return Response.json({ code: status, message }, {
    status,
    headers: { ...responseHeaders, [proxyHeaders.error]: "1" },
  })
}

function upstreamHeaders(request: Request) {
  const headers = new Headers()
  const { headers: incomingHeaders } = request
  for (const [source, destination] of [
    ["content-type", "Content-Type"],
    [proxyHeaders.userAgent, "User-Agent"],
  ]) {
    const value = incomingHeaders.get(source)
    if (value) headers.set(destination, value)
  }
  for (const name of passthroughRequestHeaders) {
    const value = incomingHeaders.get(name)
    if (value !== null) headers.set(name, value)
  }

  const encodedCookie = incomingHeaders.get(proxyHeaders.cookie)
  if (encodedCookie) {
    const bytes = Buffer.from(encodedCookie, "base64url")
    if (bytes.toString("base64url") !== encodedCookie) throw new TypeError("Invalid cookie encoding")
    const cookie = new TextDecoder("utf-8", { fatal: true }).decode(bytes)
    // Provider cookie values are percent-encoded before they cross the relay.
    if (/[^\x20-\x7e]/.test(cookie)) throw new TypeError("Invalid cookie header")
    headers.set("Cookie", cookie)
  }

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

  return new Response(upstream.body, {
    status: upstream.status,
    headers,
  })
}

function isSameOrigin(request: Request, url: URL) {
  // OpenNext can reconstruct the URL with a different hostname from the browser's.
  const fetchSite = request.headers.get("sec-fetch-site")
  if (fetchSite !== null) return fetchSite === "same-origin"

  const origin = request.headers.get("origin")
  return origin === null || origin === url.origin
}

export async function POST(request: Request, { params }: { params: Promise<{ path: string[] }> }) {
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
    const init: RequestInit & { duplex: "half" } = {
      method: "POST",
      headers,
      body: request.body,
      duplex: "half",
      cache: "no-store",
      redirect: "manual",
      signal,
    }
    return relayResponse(await fetch(upstreamOrigin + upstreamPath, init))
  } catch {
    if (request.signal.aborted) return failure(499, "网易云音乐请求已取消")
    if (deadline.aborted) return failure(504, "网易云音乐请求超时")
    return failure(502, "网易云音乐服务暂时无法访问")
  }
}
