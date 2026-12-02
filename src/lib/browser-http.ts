import axios, { type AxiosRequestConfig } from "axios"

const browserHttp = axios.create({
  // The fetch adapter can omit same-origin cookies and set the referrer policy.
  adapter: "fetch",
  withXSRFToken: false,
  validateStatus: () => true,
  responseType: "stream",
  headers: {
    Accept: false,
    "User-Agent": false,
  },
})

type BrowserRequestConfig = Pick<AxiosRequestConfig, "method" | "data" | "headers" | "fetchOptions"> & {
  signal?: AbortSignal
}

type ExternalRequestConfig = BrowserRequestConfig & { credentials?: "omit" | "same-origin" }

async function preserveAbortReason<T>(result: Promise<T>, signal?: AbortSignal) {
  try {
    return await result
  } catch (error) {
    if (signal?.aborted) throw signal.reason
    throw error
  }
}

async function request(url: string, config: BrowserRequestConfig, credentials: "omit" | "same-origin") {
  const response = await preserveAbortReason(browserHttp.request<ReadableStream<Uint8Array> | null>({
    ...config, url, withCredentials: credentials === "omit" ? false : undefined,
  }), config.signal)
  const headers = { "Content-Type": String(response.headers["content-type"] ?? "") }
  const body = new Response(response.data, { headers })
  return {
    status: response.status,
    ok: response.status >= 200 && response.status < 300,
    json: (): Promise<unknown> => preserveAbortReason(body.json(), config.signal),
    text: () => preserveAbortReason(body.text(), config.signal),
    blob: () => preserveAbortReason(body.blob(), config.signal),
    discard() {
      void body.body?.cancel().catch(() => {})
    },
  }
}

export function neteaseHttp(path: string, config: BrowserRequestConfig) {
  const url = new URL(path, globalThis.location.origin)
  if (url.origin !== globalThis.location.origin || url.username || url.password || !url.pathname.startsWith("/api/netease/")) {
    throw new TypeError("无效的网易云音乐 API 地址")
  }
  return request(url.href, { ...config, fetchOptions: { redirect: "error" } }, "omit")
}

export async function externalHttp(address: string | URL, { credentials = "omit", ...config }: ExternalRequestConfig = {}) {
  const url = new URL(address, globalThis.location?.href)
  if (url.username || url.password) throw new TypeError("请求地址不能包含用户名或密码")
  return request(url.href, config, credentials)
}
