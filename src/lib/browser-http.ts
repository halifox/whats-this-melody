import axios, { type AxiosRequestConfig } from "axios"

const browserHttp = axios.create({
  // The fetch adapter can omit same-origin cookies and set the referrer policy.
  adapter: "fetch",
  withXSRFToken: false,
  validateStatus: () => true,
  responseType: "text",
  headers: {
    Accept: false,
    "User-Agent": false,
  },
})

type BrowserRequestConfig = Pick<AxiosRequestConfig, "method" | "data" | "headers" | "responseType" | "fetchOptions"> & {
  signal?: AbortSignal
}

type ExternalRequestConfig = BrowserRequestConfig & { credentials?: "omit" | "same-origin" }

async function request<T>(url: string, config: BrowserRequestConfig, credentials: "omit" | "same-origin") {
  try {
    return await browserHttp.request<T>({ ...config, url, withCredentials: credentials === "omit" ? false : undefined })
  } catch (error) {
    if (config?.signal?.aborted) throw config.signal.reason
    throw error
  }
}

export function neteaseHttp(path: string, config: BrowserRequestConfig) {
  const url = new URL(path, globalThis.location.origin)
  if (url.origin !== globalThis.location.origin || url.username || url.password || !url.pathname.startsWith("/api/netease/")) {
    throw new TypeError("无效的网易云音乐 API 地址")
  }
  return request<string>(url.href, { ...config, fetchOptions: { redirect: "error" } }, "omit")
}

export async function externalHttp<T = string>(address: string | URL, { credentials = "omit", ...config }: ExternalRequestConfig = {}) {
  const url = new URL(address, globalThis.location?.href)
  if (url.username || url.password) throw new TypeError("请求地址不能包含用户名或密码")
  return request<T>(url.href, config, credentials)
}

export function okStatus(status: number) {
  return status >= 200 && status < 300
}
