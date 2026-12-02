import { randomInt } from "node:crypto"
import { isIP } from "node:net"

import { isAxiosError, type AxiosRequestConfig } from "axios"

import { NeteaseRequestError } from "./request-error"
import { type NeteaseParams, requestInterceptors, responseInterceptors } from "./routes"
import { neteaseAxios as axios, UpstreamTransportError } from "./transport"

const upstreamTimeout = 14_000
const maxBodyBytes = 1024 * 1024
// Advertise one IPv4 address per process, as the Enhanced server did.
const chinaPrefixes = [1, 13, 78, 85, 95, 129, 135, 153, 162, 165, 167, 181, 182, 192, 205, 207, 242]
let chineseIp: string | undefined

function getChineseIp() {
  return chineseIp ??= `116.${chinaPrefixes[randomInt(chinaPrefixes.length)]}.${randomInt(256)}.${randomInt(256)}`
}
const reservedFields = new Set([
  "cookie", "crypto", "domain", "encryptResponse", "host", "ip", "proxy", "realIP",
  "randomCNIP", "ua", "url", "__proto__", "constructor", "prototype",
])

const bodyOnlyFields = new Map([
  ["/login/qr/check", ["key"]],
  ["/captcha/sent", ["phone"]],
  ["/captcha/verify", ["phone", "captcha"]],
  ["/login/cellphone", ["phone", "captcha", "password", "md5_password", "sca"]],
])
const postOnlyPaths = new Set(["/cloud/import/check", "/cloud/import", "/scrobble"])

class RequestBodyTooLarge extends Error {}

async function readBody(request: Request, stream: ReadableStream<Uint8Array>, signal: AbortSignal) {
  if (Number(request.headers.get("content-length")) > maxBodyBytes) {
    void stream.cancel().catch(() => {})
    throw new RequestBodyTooLarge()
  }

  signal.throwIfAborted()
  const reader = stream.getReader()
  function cancel() {
    void reader.cancel().catch(() => {})
  }

  let bytes = new Uint8Array(4096)
  let size = 0
  signal.addEventListener("abort", cancel, { once: true })
  try {
    for (;;) {
      const { done, value } = await reader.read()
      signal.throwIfAborted()
      if (done) break
      const nextSize = size + value.byteLength
      if (nextSize > maxBodyBytes) {
        cancel()
        throw new RequestBodyTooLarge()
      }
      if (nextSize > bytes.byteLength) {
        const expanded = new Uint8Array(Math.max(nextSize, bytes.byteLength * 2))
        expanded.set(bytes)
        bytes = expanded
      }
      bytes.set(value, size)
      size = nextSize
    }
  } finally {
    signal.removeEventListener("abort", cancel)
    reader.releaseLock()
  }

  const contentType = request.headers.get("content-type")
  return new Response(bytes.subarray(0, size), { headers: contentType ? { "Content-Type": contentType } : {} })
}

async function readInput(request: Request, query: URLSearchParams, signal: AbortSignal) {
  const params: NeteaseParams = Object.create(null)
  let cookie: string | undefined
  let realIp = ""
  let randomChineseIp = false

  function readField(name: string, value: string) {
    if (name === "realIP") realIp = value.trim()
    else if (name === "randomCNIP") randomChineseIp = value === "true"
    else if (!reservedFields.has(name)) params[name] = value
  }

  for (const [name, value] of query) {
    readField(name, value)
  }

  if (request.body) {
    const boundedBody = await readBody(request, request.body, signal)
    const type = request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase()
    if (type === "application/x-www-form-urlencoded" || type === "multipart/form-data") {
      for (const [name, value] of await boundedBody.formData()) {
        if (name === "cookie" && typeof value === "string") {
          cookie = value
        } else if (typeof value === "string") {
          readField(name, value)
        }
      }
    } else if (type === "application/json") {
      const body: unknown = await boundedBody.json()
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        throw new Error("Expected a request object")
      }
      for (const [name, value] of Object.entries(body)) {
        if (name === "cookie" && typeof value === "string") {
          cookie = value
        } else if (value != null) {
          readField(name, typeof value === "object" ? JSON.stringify(value) : String(value))
        }
      }
    } else {
      throw new Error("Unsupported request content type")
    }
  }

  const clientIp = isIP(realIp) ? realIp : randomChineseIp ? getChineseIp() : undefined
  return { params, cookie: cookie || undefined, clientIp }
}

function failure(status: number, message: string, allow?: string) {
  return new NeteaseRequestError(status, { code: status, message }, allow)
}

const responsePaths = new WeakMap<AxiosRequestConfig, string>()

// Axios runs request interceptors in reverse registration order. Resolve the public
// route before the transport encrypts the resulting provider request.
axios.interceptors.request.use(async (config) => {
  const request = config.data
  if (!(request instanceof Request)) return config

  const path = config.url
  const configure = path ? requestInterceptors.get(path) : undefined
  if (!path || !configure) throw failure(404, "网易云音乐接口不存在")
  if (postOnlyPaths.has(path) && request.method !== "POST") {
    throw failure(405, "此网易云音乐接口需要使用 POST", "POST")
  }

  const query = new URL(request.url).searchParams
  if (bodyOnlyFields.get(path)?.some((name) => query.has(name))) {
    throw failure(400, "网易云音乐登录参数需要通过请求体提交")
  }

  const deadline = AbortSignal.timeout(upstreamTimeout)
  const caller = new AbortController()
  const cancel = () => caller.abort(failure(499, "网易云音乐请求已取消"))
  if (request.signal.aborted) cancel()
  else request.signal.addEventListener("abort", cancel, { once: true, signal: deadline })
  const signal = AbortSignal.any([caller.signal, deadline])

  let input: Awaited<ReturnType<typeof readInput>>
  try {
    signal.throwIfAborted()
    input = await readInput(request, query, signal)
    signal.throwIfAborted()
  } catch (error) {
    signal.throwIfAborted()
    if (error instanceof RequestBodyTooLarge) throw failure(413, "网易云音乐请求体过大")
    throw failure(400, "网易云音乐请求数据无效")
  }

  const { params, cookie, clientIp } = input
  const upstream = Object.assign(config, {
    data: {},
    neteaseProtocol: { cookie, clientIp },
    signal,
  })
  configure(upstream, params)
  responsePaths.set(config, path)
  return config
})

axios.interceptors.response.use((response) => {
  const path = responsePaths.get(response.config)
  if (path) responseInterceptors.get(path)?.(response)
  return response
})

axios.interceptors.response.use(undefined, (error: unknown) => {
  if (error instanceof NeteaseRequestError) throw error
  if (isAxiosError<unknown>(error) && error.response) {
    throw new NeteaseRequestError(error.response.status, error.response.data)
  }

  const reason = isAxiosError(error) && error.config?.signal instanceof AbortSignal
    ? error.config.signal.reason : error
  if (reason instanceof NeteaseRequestError) throw reason
  if ((reason instanceof Error && reason.name === "TimeoutError")
      || (error instanceof UpstreamTransportError && error.status === 504)) {
    throw failure(504, "网易云音乐请求超时")
  }
  throw failure(502, "网易云音乐服务暂不可用")
})

export { axios as neteaseAxios }
