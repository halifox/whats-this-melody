import { AxiosError, AxiosHeaders, isAxiosError, type AxiosRequestConfig, type AxiosResponse } from "axios"
import { expect, vi } from "vitest"

import { GET, POST } from "@/app/api/netease/[...endpoint]/route"

import type { NeteaseParams } from "./routes"

const { upstream } = vi.hoisted(() => ({
  upstream: vi.fn<(path: string, data: unknown, config: AxiosRequestConfig) => Promise<AxiosResponse<unknown>>>(),
}))
export { upstream }

vi.mock("./transport", async (importOriginal) => {
  const transport = await importOriginal<typeof import("./transport")>()
  const { default: axios } = await import("axios")
  return {
    ...transport,
    neteaseAxios: axios.create({
      transformRequest: [(data) => data],
      transformResponse: [(data) => data],
      adapter: async (config) => {
        const { url = "", data, signal, neteaseProtocol } = config
        try {
          const response = await upstream(url, data, { signal, neteaseProtocol })
          return { ...response, config }
        } catch (error) {
          if (isAxiosError(error) && error.response) error.response.config = config
          throw error
        }
      },
    }),
  }
})

export function callRoute(request: Request, path: string) {
  const handler = request.method === "POST" ? POST : GET
  return handler(request, { params: Promise.resolve({ endpoint: path.slice(1).split("/") }) })
}

export async function runEndpoint(
  path: string,
  params: NeteaseParams = {},
  cookie?: string,
  clientIp?: string,
) {
  const body = new URLSearchParams()
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined) body.set(name, value)
  }
  if (cookie !== undefined) body.set("cookie", cookie)
  if (clientIp !== undefined) body.set("realIP", clientIp)
  const response = await callRoute(new Request(`https://local.example/api/netease${path}`, {
    method: "POST", body,
  }), path)
  expect(response.headers.has("Set-Cookie")).toBe(false)
  return { status: response.status, body: await response.json() as unknown }
}

export function axiosReply(data: unknown, status = 200, cookies: string[] = []): AxiosResponse<unknown> {
  return {
    status,
    data,
    statusText: "",
    headers: new AxiosHeaders(cookies.length ? { "set-cookie": cookies } : {}),
    config: { headers: new AxiosHeaders() },
  }
}

export function axiosRejection(data: unknown, status: number, cookies?: string[]) {
  return new AxiosError("Upstream request failed", undefined, undefined, undefined, axiosReply(data, status, cookies))
}
