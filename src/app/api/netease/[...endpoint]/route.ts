import { isAxiosError, type AxiosRequestConfig } from "axios"

import type { EndpointRequest } from "@/server/netease/endpoint"
import { handleNeteaseRequest } from "@/server/netease/gateway"
import { neteaseEndpoints } from "@/server/netease/routes"
import { neteaseAxios as axios } from "@/server/netease/transport"

export const runtime = "nodejs"

async function changePlaylistTracks(
  path: string,
  data: EndpointRequest["data"],
  retryTrackIds: string,
  config: AxiosRequestConfig,
) {
  try {
    const response = await axios.post<unknown>(path, data, config)
    // The client checks the nested upstream code, including partial failures.
    return { status: 200, body: { status: response.status, body: response.data } }
  } catch (error) {
    if (!isAxiosError<unknown>(error) || !error.response) throw error
    const { data: body } = error.response
    if (!(body && typeof body === "object" && "code" in body && body.code === 512)) {
      return { status: 200, body }
    }
  }

  const retry = await axios.post<unknown>(path, { ...data, trackIds: retryTrackIds }, config)
  return { status: retry.status, body: retry.data }
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ endpoint: string[] }> },
) {
  const { endpoint } = await params
  const path = `/${endpoint.join("/")}`
  return handleNeteaseRequest(request, path, neteaseEndpoints.get(path), async (upstream, input) => {
    const { data, protocol, mapBody, retryTrackIds } = upstream
    const { signal, cookie, clientIp } = input
    const config = { signal, neteaseProtocol: { cookie, clientIp, ...protocol } }

    if (retryTrackIds !== undefined) {
      return changePlaylistTracks(upstream.path, data, retryTrackIds, config)
    }

    const response = await axios.post<unknown>(upstream.path, data, config)
    return { status: response.status, body: mapBody ? mapBody(response) : response.data }
  })
}

export const POST = GET
