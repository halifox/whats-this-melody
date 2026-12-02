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
  cookies?: string[]
}

export type Endpoint = (input: EndpointInput) => Promise<EndpointResult>
