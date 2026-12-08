import { AxiosHeaders, type AxiosRequestConfig, type AxiosResponse, type InternalAxiosRequestConfig } from "axios"
import { vi } from "vitest"

import { NeteaseRequestError } from "./request-error"
import { requestInterceptors, responseInterceptors, type NeteaseParams, type UpstreamProtocolOptions } from "./routes"

type UpstreamConfig = Pick<AxiosRequestConfig, "signal"> & { neteaseProtocol: UpstreamProtocolOptions }

export const upstream = vi.fn<(path: string, data: unknown, config: UpstreamConfig) => Promise<AxiosResponse<unknown>>>()

export function prepareEndpoint(
  path: string,
  params: NeteaseParams = {},
  cookie?: string,
  clientIp?: string,
) {
  const configure = requestInterceptors.get(path)
  if (!configure) throw new Error(`Missing test route ${path}`)
  const config: InternalAxiosRequestConfig & { neteaseProtocol: UpstreamProtocolOptions } = {
    url: path,
    headers: new AxiosHeaders(),
    signal: new AbortController().signal,
    data: {},
    neteaseProtocol: { cookie, clientIp },
  }
  configure(config, params)
  return config
}

export async function runEndpoint(
  path: string,
  params: NeteaseParams = {},
  cookie?: string,
  clientIp?: string,
) {
  try {
    const config = prepareEndpoint(path, params, cookie, clientIp)
    const { url, data, neteaseProtocol, signal } = config
    if (!url) throw new Error(`Missing upstream test route for ${path}`)
    const response = { ...await upstream(url, data, { neteaseProtocol, signal }), config }
    responseInterceptors.get(path)?.(response)
    return { status: response.status, body: response.data }
  } catch (error) {
    if (error instanceof NeteaseRequestError) return { status: error.status, body: error.body }
    throw error
  }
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
