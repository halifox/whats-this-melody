import axios, { type AxiosError, type AxiosRequestConfig, type AxiosResponse } from "axios"

const browserDefaults = {
  adapter: "fetch",
  withCredentials: false,
  withXSRFToken: false,
  headers: { Accept: false, "User-Agent": false },
} as const

type ResponseBody = ReadableStream<Uint8Array> | null
type Decode = "text" | "blob"

export async function decodeBrowserResponse(response: AxiosResponse<ResponseBody>, decode?: Decode) {
  const body = new Response(response.data, {
    headers: { "Content-Type": String(response.headers["content-type"] ?? "") },
  })
  try {
    if (decode === "blob") return { ...response, data: await body.blob() }
    if (decode === "text") return { ...response, data: await body.text() }
    return { ...response, data: await body.json() as unknown }
  } catch (error) {
    const signal = response.config.signal as AbortSignal | undefined
    if (signal?.aborted) throw signal.reason
    throw error
  }
}

export function discardResponseBody(error: AxiosError<ResponseBody>) {
  void error.response?.data?.cancel().catch(() => {})
}

export function createBrowserClient(
  defaults: AxiosRequestConfig = {},
  { decode, onError = discardResponseBody }: {
    decode?: Decode
    onError?: (error: AxiosError<ResponseBody>) => void | Promise<void>
  } = {},
) {
  const client = axios.create({ ...browserDefaults, ...defaults, responseType: "stream" })
  client.interceptors.request.use((config) => {
    const url = new URL(config.url ?? "", globalThis.location?.href)
    if (url.username || url.password) throw new TypeError("请求地址不能包含用户名或密码")
    config.url = url.href
    return config
  })

  client.interceptors.response.use((response) => decodeBrowserResponse(response, decode), async (error: unknown) => {
    if (axios.isAxiosError<ResponseBody>(error)) {
      const signal = error.config?.signal as AbortSignal | undefined
      if (signal?.aborted) throw signal.reason
      await onError(error)
    }
    throw error
  })
  return client
}
