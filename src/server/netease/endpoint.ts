import type { AxiosRequestConfig, AxiosResponse } from "axios"

import type { UpstreamProtocolOptions } from "./transport"

export interface EndpointInput {
  params: Record<string, string | undefined>
  files: Record<string, File | undefined>
  cookie?: string
  clientIp?: string
  signal: AbortSignal
}

export interface EndpointResult {
  status: number
  body: unknown
}

export interface EndpointRequest {
  path: string
  data: Record<string, unknown>
  protocol?: UpstreamProtocolOptions
  mapBody?: (response: AxiosResponse<unknown>) => unknown
  mapErrorBody?: (data: unknown) => unknown
}

export type RequestEndpoint = (input: EndpointInput) => EndpointRequest | EndpointResult
export type EndpointWorkflow = (input: EndpointInput) => Promise<EndpointResult>
export type Endpoint = RequestEndpoint | EndpointWorkflow

export function describeRequest(
  path: string,
  protocol: UpstreamProtocolOptions["protocol"] = "eapi",
  data: (params: EndpointInput["params"]) => Record<string, unknown> = () => ({}),
  mapBody?: EndpointRequest["mapBody"],
): RequestEndpoint {
  return ({ params }) => ({ path, data: data(params), protocol: { protocol }, mapBody })
}

export function neteaseConfig(
  { signal, cookie, clientIp }: EndpointInput,
  protocol?: UpstreamProtocolOptions,
): AxiosRequestConfig {
  return { signal, neteaseProtocol: { cookie, clientIp, ...protocol } }
}

export function upstreamResult({ status, data }: AxiosResponse<unknown>): EndpointResult {
  return { status, body: data }
}
