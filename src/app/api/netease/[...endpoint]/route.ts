import { handleNeteaseRequest } from "@/server/netease/gateway"
import { neteaseEndpoints } from "@/server/netease/routes"

export const runtime = "nodejs"

export async function GET(
  request: Request,
  { params }: { params: Promise<{ endpoint: string[] }> },
) {
  const { endpoint } = await params
  return handleNeteaseRequest(request, `/${endpoint.join("/")}`, neteaseEndpoints)
}

export const POST = GET
