import axios, { type AxiosRequestConfig, type AxiosResponse } from "axios"

export { neteaseAxios } from "./netease-protocol/client"

const browserDefaults = {
  adapter: "fetch",
  withCredentials: false,
  withXSRFToken: false,
  headers: { Accept: false, "User-Agent": false },
} as const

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
