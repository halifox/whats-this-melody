import { randomInt } from "node:crypto"
import { isIP } from "node:net"

import { isAxiosError } from "axios"

import type { EndpointInput, EndpointRequest, EndpointResult, RequestEndpoint } from "./endpoint"
import { UpstreamTransportError } from "./transport"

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

function json(body: unknown, status: number) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  })
}

function endpointResponse(body: unknown, status: number) {
  const canSendBody = Number.isInteger(status) && status >= 200 && status <= 599
    && status !== 204 && status !== 205 && status !== 304
  return json(body, canSendBody ? status : 502)
}

async function readInput(request: Request, query: URLSearchParams, signal: AbortSignal): Promise<EndpointInput> {
  const params: EndpointInput["params"] = Object.create(null)
  const files: EndpointInput["files"] = Object.create(null)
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
        } else if (!reservedFields.has(name)) {
          files[name] = value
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
  return { params, files, cookie: cookie || undefined, clientIp, signal }
}

function failure(status: number, message: string) {
  return json({ code: status, message }, status)
}

type DispatchRequest = (upstream: EndpointRequest, input: EndpointInput) => Promise<EndpointResult>

export async function handleNeteaseRequest(
  request: Request,
  path: string,
  describe: RequestEndpoint | undefined,
  dispatch: DispatchRequest,
  timeout = upstreamTimeout,
) {
  if (!describe) return failure(404, "网易云音乐接口不存在")
  if (postOnlyPaths.has(path) && request.method !== "POST") {
    const response = failure(405, "此网易云音乐接口需要使用 POST")
    response.headers.set("Allow", "POST")
    return response
  }

  const query = new URL(request.url).searchParams
  if (bodyOnlyFields.get(path)?.some((name) => query.has(name))) {
    return failure(400, "网易云音乐登录参数需要通过请求体提交")
  }

  const deadline = AbortSignal.timeout(timeout)
  const signal = AbortSignal.any([request.signal, deadline])
  let input: EndpointInput
  try {
    input = await readInput(request, query, signal)
  } catch (error) {
    if (deadline.aborted) return failure(504, "网易云音乐请求超时")
    if (request.signal.aborted) return failure(499, "网易云音乐请求已取消")
    if (error instanceof RequestBodyTooLarge) return failure(413, "网易云音乐请求体过大")
    return failure(400, "网易云音乐请求数据无效")
  }

  try {
    signal.throwIfAborted()
    const upstream = describe(input)
    const result = "path" in upstream ? await dispatch(upstream, input) : upstream
    return endpointResponse(result.body, result.status)
  } catch (error) {
    if (deadline.aborted) return failure(504, "网易云音乐请求超时")
    if (request.signal.aborted) return failure(499, "网易云音乐请求已取消")
    if (error instanceof UpstreamTransportError && error.status === 504) {
      return failure(504, "网易云音乐请求超时")
    }
    if (isAxiosError(error) && error.response) {
      return endpointResponse(error.response.data, error.response.status)
    }
    return failure(502, "网易云音乐服务暂不可用")
  }
}
