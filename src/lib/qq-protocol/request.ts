import { matchQqOperation } from "./operations"
import { clearQqSession, createQqSessionResolver, getQqToken, qqBrowserDeviceId } from "./session"
import { createQrLoginService, type QrLoginService } from "./upstream/services/auth/qrLogin"
import { createMemoryDeviceContextRepository } from "./upstream/services/auth/deviceContextStore"
import { createFetchAuthHttpClient } from "./upstream/transport/fetchAuthHttpClient"
import { deriveAndroidDevice } from "./device"
import { qqOperationFailure } from "./operation-error"

const capabilities = { channels: ["qq", "wechat"], sessionMode: "stored" } as const
let service: Promise<QrLoginService> | undefined

function qqService() {
  if (service) return service
  const deviceId = qqBrowserDeviceId()
  service = deriveAndroidDevice(deviceId).then((device) => createQrLoginService({
    http: createFetchAuthHttpClient(),
    createSessionHttp: createFetchAuthHttpClient,
    deviceRepository: createMemoryDeviceContextRepository(device),
    sessionResolver: createQqSessionResolver(deviceId),
    capabilities,
    playbackFallbackEnabled: true,
    streamUrlProbe: async () => null,
  })).catch((error) => {
    service = undefined
    throw error
  })
  return service
}

export async function requestQqMusic(
  path: string, query: URLSearchParams, signal?: AbortSignal, body?: Record<string, unknown>,
): Promise<{ status: number; body: unknown }> {
  const match = matchQqOperation(path)
  const method = body === undefined ? "GET" : "POST"
  if (!match || method !== (match.operation.method ?? "GET")) {
    return { status: 404, body: { message: "未知的 QQ 音乐操作" } }
  }
  const token = getQqToken()
  try {
    const result = await match.operation.handler({
      runtime: "serverless",
      signal, method, body: async () => body,
      contentType: body === undefined ? undefined : "application/json",
      params: match.params, token,
      query: (name) => query.get(name) ?? undefined,
      queryRaw(name) {
        const values = query.getAll(name)
        return match.operation.singleQueryValues && values.length > 1 ? values : values[0]
      },
      tokenSource: token ? "header" : undefined,
      sessionConfigured: true,
      capabilities,
      service: qqService,
    })
    if (path === "logout") {
      clearQqSession()
      service = undefined
    }
    return result
  } catch (error) {
    return qqOperationFailure(error)
  }
}
