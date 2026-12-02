import { AxiosError, AxiosHeaders, type AxiosResponse } from "axios"
import { expect } from "vitest"

import { GET } from "@/app/api/netease/[...endpoint]/route"

import type { EndpointInput } from "./endpoint"

export async function runEndpoint(
  path: string,
  params: EndpointInput["params"] = {},
  cookie?: string,
  clientIp?: string,
) {
  const body = new URLSearchParams()
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined) body.set(name, value)
  }
  if (cookie !== undefined) body.set("cookie", cookie)
  if (clientIp !== undefined) body.set("realIP", clientIp)
  const response = await GET(new Request(`https://local.example/api/netease${path}`, {
    method: "POST", body,
  }), { params: Promise.resolve({ endpoint: path.slice(1).split("/") }) })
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
