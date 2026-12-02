import { isAxiosError } from "axios"

import { neteaseConfig } from "@/server/netease/endpoint"
import { handleNeteaseRequest } from "@/server/netease/gateway"
import { neteaseEndpoints } from "@/server/netease/routes"
import { neteaseAxios as axios } from "@/server/netease/transport"

export const runtime = "nodejs"

export async function GET(
  request: Request,
  { params }: { params: Promise<{ endpoint: string[] }> },
) {
  const { endpoint } = await params
  const path = `/${endpoint.join("/")}`
  const handler = neteaseEndpoints.get(path)
  return handleNeteaseRequest(request, path, handler && (async (input) => {
    const result = await handler(input)
    if (!("path" in result)) return result

    const { path, data, protocol, mapBody, mapErrorBody } = result
    try {
      const response = await axios.post<unknown>(path, data, neteaseConfig(input, protocol))
      return { status: response.status, body: mapBody ? mapBody(response) : response.data }
    } catch (error) {
      if (!mapErrorBody || !isAxiosError(error) || !error.response) throw error
      return { status: error.response.status, body: mapErrorBody(error.response.data) }
    }
  }))
}

export const POST = GET
