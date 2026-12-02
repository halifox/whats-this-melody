import { randomInt } from "node:crypto"
import { isIP } from "node:net"

import type { Endpoint, EndpointInput } from "./endpoint"
import { UpstreamTransportError } from "./transport"

const upstreamTimeout = 14_000
// Advertise one IPv4 address per process, as the Enhanced server did.
const chinaPrefixes = [1, 13, 78, 85, 95, 129, 135, 153, 162, 165, 167, 181, 182, 192, 205, 207, 242]
const chineseIp = `116.${chinaPrefixes[randomInt(chinaPrefixes.length)]}.${randomInt(256)}.${randomInt(256)}`
const reservedFields = new Set([
  "cookie", "crypto", "domain", "encryptResponse", "host", "ip", "proxy", "realIP",
  "randomCNIP", "ua", "url", "__proto__", "constructor", "prototype",
])

function json(body: unknown, status: number) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  })
}

function failure(status: number, message: string) {
  return json({ code: status, message }, status)
}

async function readInput(request: Request, signal: AbortSignal): Promise<EndpointInput> {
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

  for (const [name, value] of new URL(request.url).searchParams) {
    readField(name, value)
  }

  if (request.body) {
    const type = request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase()
    if (type === "application/x-www-form-urlencoded" || type === "multipart/form-data") {
      for (const [name, value] of await request.formData()) {
        if (name === "cookie" && typeof value === "string") {
          cookie = value
        } else if (typeof value === "string") {
          readField(name, value)
        } else if (!reservedFields.has(name)) {
          files[name] = value
        }
      }
    } else if (type === "application/json") {
      const body: unknown = await request.json()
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

  const clientIp = isIP(realIp) ? realIp : randomChineseIp ? chineseIp : undefined
  return { params, files, cookie: cookie || undefined, clientIp, signal }
}

export async function handleNeteaseRequest(
  request: Request,
  path: string,
  endpoints: ReadonlyMap<string, Endpoint>,
  timeout = upstreamTimeout,
) {
  const endpoint = endpoints.get(path)
  if (!endpoint) return failure(404, "网易云音乐接口不存在")

  const deadline = AbortSignal.timeout(timeout)
  const signal = AbortSignal.any([request.signal, deadline])
  let input: EndpointInput
  try {
    input = await readInput(request, signal)
  } catch {
    return failure(400, "网易云音乐请求数据无效")
  }

  try {
    signal.throwIfAborted()
    const result = await endpoint(input)
    const status = Number.isInteger(result.status) && result.status >= 200 && result.status <= 599
      && result.status !== 204 && result.status !== 205 && result.status !== 304
      ? result.status : 502
    return json(result.body, status)
  } catch (error) {
    if (deadline.aborted) return failure(504, "网易云音乐请求超时")
    if (request.signal.aborted) return failure(499, "网易云音乐请求已取消")
    if (error instanceof UpstreamTransportError && error.status === 504) {
      return failure(504, "网易云音乐请求超时")
    }
    return failure(502, "网易云音乐服务暂不可用")
  }
}
