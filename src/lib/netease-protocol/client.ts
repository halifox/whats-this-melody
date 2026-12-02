import axios, { type AxiosRequestConfig, type AxiosResponse, type InternalAxiosRequestConfig } from "axios"

import { getPreferences } from "@/features/settings/preferences"
import { getNeteaseCookie, NeteaseHttpError } from "../netease-session"
import { upstreamOrigin } from "./bridge"
import { playlistRetries, playlistTracksPath } from "./library"
import { NeteaseRequestError } from "./request-error"
import { requestInterceptors, responseInterceptors, type NeteaseParams, type UpstreamProtocolOptions } from "./routes"
import { bootstrap, decodeResponse, encodeRequest, getChineseIp, isRelayError, wireDefaults, type WireBody } from "./wire"

declare module "axios" {
  interface AxiosRequestConfig {
    netease?: { noCookie?: boolean; checkCode?: "catalog" | "library" }
  }
}

const reservedFields = new Set([
  "cookie", "crypto", "domain", "encryptResponse", "host", "ip", "noCookie", "proxy", "realIP",
  "randomCNIP", "ua", "url", "__proto__", "constructor", "prototype",
])
const bodyOnlyFields = new Map([
  ["/login/qr/check", ["key"]],
  ["/captcha/sent", ["phone"]],
  ["/captcha/verify", ["phone", "captcha"]],
  ["/login/cellphone", ["phone", "captcha", "password", "md5_password", "sca"]],
])
const postOnlyPaths = new Set(["/cloud/import/check", "/cloud/import", "/scrobble"])

type NeteaseEnvelope = {
  code?: number
  status?: number
  message?: string
  msg?: string
  body?: { code?: number; message?: string; msg?: string }
}

type RequestContext = {
  path: string
  signal: AbortSignal
  preserveResourceIds: boolean | undefined
  requestedType: AxiosRequestConfig["responseType"]
  validateStatus: AxiosRequestConfig["validateStatus"]
}
const contexts = new WeakMap<InternalAxiosRequestConfig, RequestContext>()

function failure(status: number, message: string) {
  return new NeteaseHttpError(status, { code: status, message })
}

function fields(source: unknown, serializeObjects = false): [string, string][] {
  if (source == null) return []
  if (source instanceof URLSearchParams || source instanceof FormData) {
    return Array.from(source).filter((entry): entry is [string, string] => typeof entry[1] === "string")
  }
  if (typeof source === "object" && !Array.isArray(source)) {
    return Object.entries(source).flatMap(([name, value]) => value == null ? [] : [
      [name, serializeObjects && typeof value === "object" ? JSON.stringify(value) : String(value)],
    ])
  }
  throw failure(400, "网易云音乐请求数据无效")
}

function bodyFields(config: InternalAxiosRequestConfig) {
  const data: unknown = config.data
  if (typeof data !== "string") return fields(data, true)
  const type = String(config.headers.getContentType() ?? "").split(";", 1)[0].trim().toLowerCase()
  if (type === "application/x-www-form-urlencoded") return fields(new URLSearchParams(data))
  if (type === "application/json") {
    try {
      const parsed: unknown = JSON.parse(data)
      if (parsed && typeof parsed === "object") return fields(parsed, true)
    } catch {
      throw failure(400, "网易云音乐请求数据无效")
    }
  }
  throw failure(400, "网易云音乐请求数据无效")
}

function validIp(address: string) {
  if (address.includes(":")) {
    if (!/^[a-fA-F0-9:.]+$/.test(address)) return false
    try {
      return new URL(`http://[${address}]`).hostname.startsWith("[")
    } catch {
      return false
    }
  }
  return /^(?:0|[1-9]\d{0,2})(?:\.(?:0|[1-9]\d{0,2})){3}$/.test(address)
    && address.split(".").every((part) => Number(part) <= 255)
}

function logicalInput(config: InternalAxiosRequestConfig, url: URL) {
  const path = url.pathname
  const query = [...url.searchParams, ...fields(config.params)]
  const bodyOnly = bodyOnlyFields.get(path)
  if (bodyOnly && query.some(([name]) => bodyOnly.includes(name))) {
    throw failure(400, "网易云音乐登录参数需要通过请求体提交")
  }
  if (config.method !== "post" && (config.method !== "get" || postOnlyPaths.has(path))) {
    throw failure(405, "此网易云音乐接口需要使用 POST")
  }

  const params: NeteaseParams = Object.create(null)
  let explicitCookie: string | undefined
  let noCookie = config.netease?.noCookie === true
  let realIp = ""
  let randomChineseIp = false
  for (const [name, value] of [...query, ...bodyFields(config)]) {
    if (name === "cookie") explicitCookie = value
    else if (name === "noCookie") noCookie ||= value === "true"
    else if (name === "realIP") realIp = value.trim()
    else if (name === "randomCNIP") randomChineseIp = value === "true"
    else if (!reservedFields.has(name)) params[name] = value
  }
  const prefs = getPreferences()
  if (prefs.useRealIP) {
    if (prefs.realIP.trim()) realIp = prefs.realIP.trim()
    else randomChineseIp = true
  }
  const cookie = explicitCookie ?? (noCookie ? "" : getNeteaseCookie())
  const clientIp = validIp(realIp) ? realIp : randomChineseIp ? getChineseIp() : undefined
  return { params, options: { cookie, clientIp } }
}

function throwTransportError(error: unknown, signal?: AbortSignal): never {
  signal?.throwIfAborted()
  if (error instanceof NeteaseRequestError) throw new NeteaseHttpError(error.status, error.body)
  if (error instanceof NeteaseHttpError || error instanceof TypeError && error.message === "无效的网易云音乐 API 地址") throw error
  throw failure(502, "网易云音乐服务暂不可用")
}

function checkLogicalCode(response: AxiosResponse<unknown>, checkCode: AxiosRequestConfig["netease"]) {
  const { data } = response
  if (checkCode?.checkCode === "library" && data === null) throw new Error("网易云音乐未返回有效的响应")
  if (typeof data !== "object" || data === null) return response
  const payload = data as NeteaseEnvelope
  if (checkCode?.checkCode === "catalog") {
    if (typeof payload.code === "number" && payload.code !== 0 && payload.code !== 200) {
      throw new NeteaseHttpError(payload.code, data)
    }
  }
  if (checkCode?.checkCode === "library") {
    const code = payload.body?.code ?? payload.code ?? payload.status ?? 200
    if (code !== 200) {
      throw new Error(payload.body?.message || payload.body?.msg || payload.message || payload.msg || `操作失败（${code}）`)
    }
  }
  return response
}

export const neteaseAxios = axios.create({
  ...wireDefaults,
  responseType: undefined,
  validateStatus: (status) => status === 200,
})

neteaseAxios.interceptors.request.use(async (config) => {
  const deadline = AbortSignal.timeout(15_000)
  const signal = config.signal ? AbortSignal.any([config.signal as AbortSignal, deadline]) : deadline
  try {
    signal.throwIfAborted()
    const path = config.url ?? ""
    if (!/^\/?[\w-]+(?:\/[\w-]+)*(?:\?[^#\r\n]*)?$/.test(path)) {
      throw new TypeError("无效的网易云音乐 API 地址")
    }
    const url = new URL(path, upstreamOrigin)
    const configure = requestInterceptors.get(url.pathname)
    if (!configure) throw failure(404, "网易云音乐接口不存在")

    const { params, options } = logicalInput(config, url)
    const requestedType = config.responseType
    const validateStatus = config.validateStatus
    const upstream: InternalAxiosRequestConfig & { neteaseProtocol?: UpstreamProtocolOptions } = config
    const mapped = Object.assign(upstream, { data: {}, neteaseProtocol: options, signal })
    configure(mapped, params)
    const request = await encodeRequest(mapped.url ?? "", mapped.data, mapped.neteaseProtocol, signal)
    signal.throwIfAborted()
    contexts.set(config, { path: url.pathname, signal, preserveResourceIds: mapped.neteaseProtocol.preserveResourceIds, requestedType, validateStatus })
    delete upstream.neteaseProtocol
    config.url = request.url
    config.baseURL = undefined
    config.params = undefined
    config.method = "post"
    config.data = request.params
    config.headers.set(Object.fromEntries(request.headers))
    config.responseType = wireDefaults.responseType
    config.validateStatus = wireDefaults.validateStatus
    config.withCredentials = false
    config.withXSRFToken = false
    config.fetchOptions = wireDefaults.fetchOptions
    return config
  } catch (error) {
    return throwTransportError(error, signal)
  }
})

neteaseAxios.interceptors.response.use(async (raw: AxiosResponse<WireBody>) => {
  const context = contexts.get(raw.config)
  if (!context) throw failure(502, "网易云音乐服务暂不可用")
  const { path, preserveResourceIds, requestedType, signal, validateStatus } = context
  let response: AxiosResponse<unknown>
  const retry = isRelayError(raw) ? undefined : playlistRetries.get(raw.config)
  let didRetry = false
  try {
    response = await decodeResponse(raw, { preserveResourceIds }, requestedType)
    const data = response.data as NeteaseEnvelope | null
    if (retry && data?.code === 512) {
      didRetry = true
      signal.throwIfAborted()
      const request = await encodeRequest(playlistTracksPath, retry.data, retry.neteaseProtocol, signal)
      const result = await bootstrap.post<WireBody>(request.url, request.params, {
        headers: Object.fromEntries(request.headers), signal,
      })
      response = await decodeResponse(result, retry.neteaseProtocol, requestedType)
      response.config = raw.config
    }
    signal.throwIfAborted()
  } catch (error) {
    return throwTransportError(error, signal)
  }

  if (retry && !didRetry) {
    if (response.status === 200) response.data = { status: response.status, body: response.data }
    response.status = 200
  }
  if (validateStatus && !validateStatus(response.status)) {
    if (requestedType === "stream") void (response.data as WireBody)?.cancel().catch(() => {})
    throw new NeteaseHttpError(response.status, response.data)
  }
  if (response.status === 200 && (!requestedType || requestedType === "json")) {
    responseInterceptors.get(path)?.(response)
  }
  return checkLogicalCode(response, raw.config.netease)
}, (error: unknown) => {
  if (!axios.isAxiosError(error) || !error.config) throw error
  return throwTransportError(error, contexts.get(error.config)?.signal)
})
