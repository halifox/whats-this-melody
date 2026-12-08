import { createBrowserClient, decodeBrowserResponse } from "@/lib/browser-http"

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

export const lastfmAxios = createBrowserClient({ withCredentials: undefined }, {
  async onError(error) {
    if (!error.response) return
    const response = await decodeBrowserResponse(error.response)
    checkLastfmCode(response.data)
    throw new LastfmError(response.status, `Last.fm 请求失败 (${response.status})`)
  },
})

lastfmAxios.interceptors.request.use((config) => {
  const deadline = AbortSignal.timeout(15_000)
  config.signal = config.signal ? AbortSignal.any([config.signal as AbortSignal, deadline]) : deadline
  return config
})

lastfmAxios.interceptors.response.use((response) => {
  checkLastfmCode(response.data)
  return response
})
