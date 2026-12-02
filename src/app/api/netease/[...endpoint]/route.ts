import { neteaseAxios as axios } from "@/server/netease/gateway"
import { NeteaseRequestError } from "@/server/netease/request-error"

export const runtime = "nodejs"

function json(body: unknown, status: number, allow?: string) {
  const canSendBody = Number.isInteger(status) && status >= 200 && status <= 599
    && status !== 204 && status !== 205 && status !== 304
  const headers = new Headers({ "Cache-Control": "no-store" })
  if (allow) headers.set("Allow", allow)
  return Response.json(body, { status: canSendBody ? status : 502, headers })
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ endpoint: string[] }> },
) {
  const { endpoint } = await params
  try {
    const { data, status } = await axios.post<unknown>(`/${endpoint.join("/")}`, request)
    return json(data, status)
  } catch (error) {
    if (error instanceof NeteaseRequestError) return json(error.body, error.status, error.allow)
    throw error
  }
}

export const POST = GET
