import axios, { type AxiosRequestConfig, type AxiosResponse } from "axios"
import { getPreferences } from "@/features/settings/preferences"
import { getNeteaseCookie, NeteaseHttpError } from "./netease-session"

declare module "axios" {
  interface AxiosRequestConfig {
    netease?: { noCookie?: boolean; checkCode?: "catalog" | "library" }
  }
}

const browserDefaults = {
  adapter: "fetch",
  withCredentials: false,
  withXSRFToken: false,
  headers: { Accept: false, "User-Agent": false },
} as const

function withCookie(body: unknown, cookie: string) {
  if (body instanceof FormData) {
    const form = new FormData()
    body.forEach((value, key) => form.append(key, value))
    form.set("cookie", cookie)
    return form
  }

  if (body === undefined || body instanceof URLSearchParams) {
    const form = new URLSearchParams(body)
    form.set("cookie", cookie)
    return form
  }

  throw new Error("网易云音乐账号请求需要表单数据")
}

function preserveAbortReason(error: unknown): never {
  if (axios.isAxiosError(error)) {
    const signal = error.config?.signal as AbortSignal | undefined
    if (signal?.aborted) throw signal.reason
  }
  throw error
}

function responseBody(response: AxiosResponse<ReadableStream<Uint8Array> | null>) {
  return new Response(response.data, {
    headers: { "Content-Type": String(response.headers["content-type"] ?? "") },
  })
}

async function decodeResponse(response: AxiosResponse<ReadableStream<Uint8Array> | null>, decode?: "text" | "blob") {
  const body = responseBody(response)
  try {
    if (decode === "blob") return { ...response, data: await body.blob() }
    else if (decode === "text") return { ...response, data: await body.text() }
    return { ...response, data: await body.json() as unknown }
  } catch (error) {
    const signal = response.config.signal as AbortSignal | undefined
    if (signal?.aborted) throw signal.reason
    throw error
  }
}

async function decodeError(response: AxiosResponse<ReadableStream<Uint8Array> | null>): Promise<unknown> {
  return responseBody(response).json().catch(() => null)
}

type NeteaseEnvelope = {
  code?: number
  status?: number
  message?: string
  msg?: string
  body?: { code?: number; message?: string; msg?: string }
}

export const neteaseAxios = axios.create({
  ...browserDefaults,
  // Resolve the HTTP status before decoding the response body.
  responseType: "stream",
})

neteaseAxios.interceptors.request.use((config) => {
  const path = config.url ?? ""
  const prefix = "/api/netease/"
  const origin = globalThis.location.origin
  const url = new URL(prefix + path.replace(/^\//, ""), origin)
  if (/^(\/\/|[\w+.-]+:)/.test(path) || url.origin !== origin || !url.pathname.startsWith(prefix)) {
    throw new TypeError("无效的网易云音乐 API 地址")
  }

  const source = config.params as Record<string, unknown> | URLSearchParams | undefined
  const query = new URLSearchParams()
  let explicitCookie: unknown
  let noCookie = config.netease?.noCookie === true
  if (source instanceof URLSearchParams) {
    source.forEach((value, name) => query.append(name, value))
    explicitCookie = source.get("cookie")
    noCookie ||= source.get("noCookie") === "true"
  } else if (source) {
    const { cookie, ...params } = source
    explicitCookie = cookie
    noCookie ||= params.noCookie === true
    for (const [name, value] of Object.entries(params)) {
      if (value !== undefined) query.set(name, String(value))
    }
  }
  query.delete("cookie")
  if (typeof explicitCookie !== "string") explicitCookie = url.searchParams.get("cookie")
  if (url.searchParams.has("cookie")) url.searchParams.delete("cookie")
  const { useRealIP, realIP } = getPreferences()
  if (useRealIP) {
    if (realIP.trim()) query.set("realIP", realIP.trim())
    else query.set("randomCNIP", "true")
  }

  const cookie = typeof explicitCookie === "string" ? explicitCookie : noCookie ? "" : getNeteaseCookie()
  if (cookie) {
    config.method = "post"
    config.data = withCookie(config.data, cookie)
  }
  config.headers.setContentType(config.data instanceof URLSearchParams ? "application/x-www-form-urlencoded;charset=UTF-8" : false)

  const deadline = AbortSignal.timeout(15_000)
  config.signal = config.signal ? AbortSignal.any([config.signal as AbortSignal, deadline]) : deadline
  config.url = url.href
  config.baseURL = undefined
  config.withCredentials = false
  config.fetchOptions = { redirect: "error" }
  config.params = query
  return config
})

neteaseAxios.interceptors.response.use(async (raw) => {
  const response = await decodeResponse(raw)
  const { data } = response
  const checkCode = response.config.netease?.checkCode
  if (checkCode === "library" && data === null) throw new Error("网易云音乐未返回有效的响应")
  if (typeof data !== "object" || data === null) return response

  const payload = data as NeteaseEnvelope
  if (checkCode === "catalog") {
    if (typeof payload.code === "number" && payload.code !== 0 && payload.code !== 200) {
      throw new NeteaseHttpError(payload.code, data)
    }
  }
  if (checkCode === "library") {
    const code = payload.body?.code ?? payload.code ?? payload.status ?? 200
    if (code !== 200) {
      throw new Error(payload.body?.message || payload.body?.msg || payload.message || payload.msg || `操作失败（${code}）`)
    }
  }
  return response
}, async (error: unknown) => {
  if (axios.isAxiosError(error) && error.response) {
    throw new NeteaseHttpError(error.response.status, await decodeError(error.response))
  }
  preserveAbortReason(error)
})

export class LastfmError extends Error {
  readonly code: number

  constructor(code: number, message: string) {
    super(message)
    this.code = code
  }
}

function checkLastfmCode(payload: unknown) {
  if (payload && typeof payload === "object" && "error" in payload && typeof payload.error === "number") {
    const message = "message" in payload && typeof payload.message === "string" ? payload.message : "Last.fm 请求失败"
    throw new LastfmError(payload.error, message)
  }
}

type ExternalService = "streaming" | "lastfm" | "download"

function createExternalClient(
  defaults: AxiosRequestConfig,
  options: { decode?: "text" | "blob"; service?: ExternalService },
) {
  const { decode, service } = options
  const client = axios.create({ ...browserDefaults, ...defaults, responseType: "stream" })
  client.interceptors.request.use((config) => {
    const url = new URL(config.url ?? "", globalThis.location?.href)
    if (url.username || url.password) throw new TypeError("请求地址不能包含用户名或密码")
    config.url = url.href
    if (service === "lastfm") {
      const deadline = AbortSignal.timeout(15_000)
      config.signal = config.signal ? AbortSignal.any([config.signal as AbortSignal, deadline]) : deadline
    }
    return config
  })

  client.interceptors.response.use(async (raw) => {
    const response = await decodeResponse(raw, decode)
    if (service === "lastfm") checkLastfmCode(response.data)
    return response
  }, async (error: unknown) => {
    if (axios.isAxiosError(error)) {
      const signal = error.config?.signal as AbortSignal | undefined
      if (signal?.aborted) throw signal.reason
      if (error.response) {
        const { status, data } = error.response
        if (service === "lastfm") {
          const response = await decodeResponse(error.response)
          checkLastfmCode(response.data)
          throw new LastfmError(status, `Last.fm 请求失败 (${status})`)
        }
        void (data as ReadableStream | null)?.cancel().catch(() => {})
        if (service === "download") throw new Error(`下载失败（${status}）`, { cause: error })
        if (service === "streaming") {
          if (status === 401 || status === 403) throw new Error("服务器拒绝访问，请检查账号和密码", { cause: error })
          throw new Error(`服务器返回 HTTP ${status}`, { cause: error })
        }
      } else if (service === "streaming") {
        throw new Error("无法连接到服务器，请检查地址、HTTPS 和跨域访问设置", { cause: error })
      }
    }
    throw error
  })
  return client
}

export const externalAxios = createExternalClient({}, { decode: "text" })
export const streamingAxios = createExternalClient(
  { withCredentials: undefined, fetchOptions: { referrerPolicy: "no-referrer" } },
  { service: "streaming" },
)
export const lastfmAxios = createExternalClient({ withCredentials: undefined }, { service: "lastfm" })
export const downloadAxios = createExternalClient(
  { fetchOptions: { referrerPolicy: "no-referrer" } },
  { decode: "blob", service: "download" },
)
