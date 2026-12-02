import type { AxiosResponse } from "axios"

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
  retryTrackIds?: string
}

export type RequestEndpoint = (input: EndpointInput) => EndpointRequest | EndpointResult
export type Endpoint = RequestEndpoint

export function describeRequest(
  path: string,
  protocol: UpstreamProtocolOptions["protocol"] = "eapi",
  data: (params: EndpointInput["params"]) => Record<string, unknown> = () => ({}),
  mapBody?: EndpointRequest["mapBody"],
): RequestEndpoint {
  return ({ params }) => ({ path, data: data(params), protocol: { protocol }, mapBody })
}
