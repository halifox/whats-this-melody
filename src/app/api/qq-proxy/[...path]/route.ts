import { decodeQqHeader, encodeQqHeader, qqProxyHeaders, qqUpstreamResponseHeaders } from "@/features/qq/protocol/bridge"

const providerPaths = new Map<string, readonly string[]>([
  ["u.y.qq.com", ["/cgi-bin/musicu.fcg"]],
  ["c.y.qq.com", [
    "/base/fcgi-bin/fcg_global_comment_h5.fcg",
    "/fav/fcgi-bin/fcg_get_profile_order_asset.fcg",
    "/lyric/fcgi-bin/fcg_query_lyric_new.fcg",
    "/qzone/fcg-bin/fcg_ucc_getcdinfo_byids_cp.fcg",
    "/rsc/fcgi-bin/fcg_user_created_diss",
    "/v8/fcg-bin/fcg_v8_album_info_cp.fcg",
  ]],
  ["api.tencentmusic.com", ["/tme/trpc/proxy"]],
  ["xui.ptlogin2.qq.com", ["/ssl/ptqrshow", "/ssl/ptqrlogin"]],
  ["ssl.ptlogin2.graph.qq.com", ["/check_sig"]],
  ["graph.qq.com", ["/oauth2.0/login_jump", "/oauth2.0/authorize"]],
  ["open.weixin.qq.com", ["/connect/qrconnect"]],
  ["lp.open.weixin.qq.com", ["/connect/l/qrconnect"]],
])

const allowedHeaders = new Set([
  "accept", "accept-encoding", "content-type", "cookie", "origin", "referer", "user-agent",
  "q-ua", "qimei", "qimei36", "x-sign", "x-sign-version", "x-tme-login-type",
  "method", "service", "appid", "sign", "timestamp",
])
const cacheHeaders = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }

function failure(status: number, message: string) {
  return Response.json({ code: status, message }, { status, headers: { ...cacheHeaders, [qqProxyHeaders.error]: "1" } })
}

type Context = { params: Promise<{ path: string[] }> }

async function relay(request: Request, { params }: Context) {
  const incoming = new URL(request.url)
  const origin = request.headers.get("origin")
  const site = request.headers.get("sec-fetch-site")
  if (site ? site !== "same-origin" : origin && origin !== incoming.origin) {
    return failure(403, "只允许同源请求")
  }
  const [host, ...segments] = (await params).path
  const pathname = `/${segments.join("/")}`
  const wechatQrImage = host === "open.weixin.qq.com" && /^\/connect\/qrcode\/[a-zA-Z0-9_-]+$/.test(pathname)
  if (incoming.search || !(providerPaths.get(host)?.includes(pathname) || wechatQrImage)) {
    return failure(404, "QQ 音乐接口不存在")
  }
  const headers = new Headers()
  let query = ""
  try {
    const encoded = request.headers.get(qqProxyHeaders.request)
    const entries = encoded ? decodeQqHeader(encoded) : {}
    if (!entries || typeof entries !== "object" || Array.isArray(entries)) return failure(400, "QQ 音乐请求头无效")
    for (const [name, value] of Object.entries(entries)) {
      if (allowedHeaders.has(name.toLowerCase()) && typeof value === "string") headers.set(name, value)
    }
    const encodedQuery = request.headers.get(qqProxyHeaders.query)
    if (encodedQuery) {
      const decoded = decodeQqHeader(encodedQuery)
      if (typeof decoded !== "string" || !decoded.startsWith("?") || decoded.includes("#") || /\s/.test(decoded)) {
        return failure(400, "QQ 音乐请求查询无效")
      }
      query = decoded
    }
  } catch {
    return failure(400, "QQ 音乐请求头无效")
  }
  const deadline = AbortSignal.timeout(20_000)
  try {
    const method = request.method
    const init: RequestInit & { duplex: "half" } = {
      method, headers, body: method === "POST" ? request.body : undefined,
      duplex: "half", cache: "no-store", redirect: "manual", signal: AbortSignal.any([request.signal, deadline]),
    }
    const upstream = await fetch(`https://${host}${pathname}${query}`, init)
    const responseHeaders = new Headers(cacheHeaders)
    responseHeaders.set("Content-Type", "application/octet-stream")
    responseHeaders.set(qqProxyHeaders.status, String(upstream.status))
    const metadata = qqUpstreamResponseHeaders.flatMap((name) => {
      const value = upstream.headers.get(name)
      return value ? [[name, value]] : []
    })
    if (metadata.length) responseHeaders.set(qqProxyHeaders.response, encodeQqHeader(Object.fromEntries(metadata)))
    const location = upstream.headers.get("Location")
    if (location) responseHeaders.set(qqProxyHeaders.location, location)
    const upstreamHeaders = upstream.headers as Headers & { getAll?: (name: string) => string[] }
    const cookies = upstreamHeaders.getSetCookie?.() ?? upstreamHeaders.getAll?.("Set-Cookie") ?? []
    if (cookies.length) responseHeaders.set(qqProxyHeaders.cookies, encodeQqHeader(cookies))
    return new Response(upstream.body, { headers: responseHeaders })
  } catch {
    if (request.signal.aborted) return failure(499, "QQ 音乐请求已取消")
    if (deadline.aborted) return failure(504, "QQ 音乐请求超时")
    return failure(502, "QQ 音乐服务暂时无法访问")
  }
}

export const GET = relay
export const POST = relay
