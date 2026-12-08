import axios from "axios"
import { decodeQqHeader, encodeQqHeader, qqProxyHeaders, qqProxyPath, qqUpstreamResponseHeaders } from "./bridge"

const client = axios.create({
  adapter: "fetch",
  withXSRFToken: false,
  responseType: "stream",
  transformRequest: [(body) => body],
  transformResponse: [(body) => body],
  validateStatus: () => true,
  fetchOptions: { cache: "no-store", redirect: "error" },
  redact: ["data", qqProxyHeaders.request, qqProxyHeaders.query, qqProxyHeaders.cookies],
})

const upstreamCookies = new WeakMap<Headers, string[]>()

export function qqSetCookies(headers: Pick<Headers, "get"> & { getSetCookie?(): string[] }) {
  return (headers instanceof Headers ? upstreamCookies.get(headers) : undefined) ?? headers.getSetCookie?.() ?? []
}

async function send(input: URL, method: string, headers: Headers, body: BodyInit | null | undefined, signal?: AbortSignal | null) {
  const response = await client.request<ReadableStream<Uint8Array> | null>({
    url: new URL(qqProxyPath + input.hostname + input.pathname, location.origin).href,
    method,
    signal: signal ?? undefined,
    data: body,
    headers: {
      [qqProxyHeaders.request]: encodeQqHeader(Object.fromEntries(headers)),
      ...(input.search ? { [qqProxyHeaders.query]: encodeQqHeader(input.search) } : {}),
    },
  })
  if (response.headers[qqProxyHeaders.error] === "1") {
    await response.data?.cancel().catch(() => undefined)
    throw Object.assign(new Error("QQ Music relay request failed"), { httpStatus: response.status })
  }
  const status = Number(response.headers[qqProxyHeaders.status])
  if (!Number.isInteger(status) || status < 200 || status > 599) {
    await response.data?.cancel().catch(() => undefined)
    throw new Error("Invalid QQ Music relay response")
  }
  const upstreamHeaders = new Headers()
  const metadataHeader = response.headers[qqProxyHeaders.response]
  if (typeof metadataHeader === "string") {
    const metadata = decodeQqHeader(metadataHeader) as Record<string, unknown> | null
    for (const name of qqUpstreamResponseHeaders) {
      const value = metadata?.[name]
      if (typeof value === "string") upstreamHeaders.set(name, value)
    }
  }
  const target = response.headers[qqProxyHeaders.location]
  if (typeof target === "string") upstreamHeaders.set("Location", target)
  const cookieHeader = response.headers[qqProxyHeaders.cookies]
  let cookies: string[] = []
  if (typeof cookieHeader === "string") {
    const decoded = decodeQqHeader(cookieHeader)
    if (Array.isArray(decoded)) cookies = decoded.filter((cookie): cookie is string => typeof cookie === "string")
  }
  const noBody = method === "HEAD" || [204, 205, 304].includes(status)
  const result = new Response(noBody ? null : response.data, { status, headers: upstreamHeaders })
  if (cookies.length) upstreamCookies.set(result.headers, cookies)
  return result
}

export async function qqFetch(input: string | URL, init: RequestInit = {}) {
  let target = new URL(input)
  let method = String(init.method ?? "GET").toUpperCase()
  let body = init.body
  const headers = new Headers(init.headers)
  for (let hops = 0; hops < 4; hops++) {
    const response = await send(target, method, headers, body, init.signal)
    const redirect = response.headers.get("Location")
    if (!redirect || ![301, 302, 303, 307, 308].includes(response.status) || init.redirect === "manual") return response
    await response.body?.cancel().catch(() => undefined)
    if (init.redirect === "error") throw new Error("Unexpected QQ Music redirect")
    const next = new URL(redirect, target)
    if (next.origin !== target.origin) headers.delete("Cookie")
    target = next
    if (response.status === 303 || ([301, 302].includes(response.status) && method === "POST")) {
      method = "GET"
      body = undefined
      headers.delete("Content-Type")
    }
  }
  throw new Error("QQ Music redirect limit exceeded")
}
