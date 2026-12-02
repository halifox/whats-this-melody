// Request behavior adapted from NeteaseCloudMusicApiEnhanced 4.40.1 under the MIT license.
import axios, { AxiosHeaders, type AxiosRequestConfig, type AxiosResponse } from "axios"
import { md5 } from "js-md5"
import { z } from "zod"

import { proxyHeaders, routePrefix, upstreamOrigin } from "./bridge"
import { decodeXeapiBody, decodeXeapiPublicKey, encodeXeapi, signKeyExchange, type XeapiPublicKey } from "./crypto"
import type { UpstreamProtocolOptions } from "./routes"
import { parseCookies, serializeCookies } from "./session"

const androidUserAgent = "NeteaseMusic/9.5.61.260802021928(9005061);Dalvik/2.1.0 (Linux; U; Android 12; HBN-AL00 Build/cd737a2.0)"
const statusAsSuccess = new Set([201, 302, 400, 502, 800, 801, 802, 803])
const contentType = "application/x-www-form-urlencoded;charset=utf-8"
const identityTtlMs = 12 * 60 * 60 * 1000
const relayCookiesSchema = z.array(z.string())
const keyExchangeSchema = z.object({
  code: z.literal(200),
  data: z.object({
    encryptedData: z.string(),
    timestamp: z.union([z.string(), z.number()]),
    signature: z.string(),
  }),
})

export type WireBody = ReadableStream<Uint8Array> | null

export const wireDefaults: AxiosRequestConfig = {
  adapter: "fetch",
  withCredentials: false,
  withXSRFToken: false,
  headers: { Accept: false, "User-Agent": false },
  fetchOptions: { cache: "no-store", redirect: "follow" },
  redact: ["data", proxyHeaders.cookie, proxyHeaders.setCookie, "Set-Cookie", "x-music-u"],
  responseType: "stream",
  validateStatus: () => true,
  transformRequest: [(data) => data],
  transformResponse: [(data) => data],
}
export const bootstrap = axios.create(wireDefaults)

// Cache completed setup only, so an aborted caller cannot interrupt another caller’s setup.
const keys = new Map<string, { key: XeapiPublicKey; validUntil: number }>()
const guests = new Map<string, { token: string; validUntil: number }>()
let identity: { deviceId: string; clientId: string } | undefined

function randomInt(max: number) {
  const range = 0x1_0000_0000
  const limit = range - range % max
  const sample = new Uint32Array(1)
  do { crypto.getRandomValues(sample) } while (sample[0] >= limit)
  return sample[0] % max
}

function randomHex(length: number) {
  return Array.from(crypto.getRandomValues(new Uint8Array(length)), (byte) => byte.toString(16).padStart(2, "0")).join("")
}

function getIdentity() {
  return identity ??= {
    deviceId: randomHex(26).toUpperCase(),
    clientId: `${Array.from({ length: 6 }, () => String.fromCharCode(97 + randomInt(26))).join("")}.${Date.now()}.01.0`,
  }
}

const chinaPrefixes = [1, 13, 78, 85, 95, 129, 135, 153, 162, 165, 167, 181, 182, 192, 205, 207, 242]
let chineseIp: string | undefined
export function getChineseIp() {
  return chineseIp ??= `116.${chinaPrefixes[randomInt(chinaPrefixes.length)]}.${randomInt(256)}.${randomInt(256)}`
}

export function isRelayError(response: AxiosResponse) {
  return response.headers[proxyHeaders.error] === "1"
}

function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" ? value as Record<string, unknown> : {}
}

function proxyUrl(url: URL) {
  return new URL(routePrefix + url.pathname, globalThis.location?.origin).href
}

function encodeHeader(value: string) {
  const bytes = new TextEncoder().encode(value)
  return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""))
    .replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")
}

function decodeCookies(response: AxiosResponse) {
  const headers = response.headers instanceof AxiosHeaders ? response.headers : new AxiosHeaders()
  if (headers !== response.headers) {
    for (const [name, value] of Object.entries(response.headers)) {
      if (value !== undefined) headers.set(name, value)
    }
  }
  const encoded = headers.get(proxyHeaders.setCookie)
  headers.delete(proxyHeaders.setCookie)
  if (typeof encoded === "string" && encoded) {
    const decoded = atob(encoded.replaceAll("-", "+").replaceAll("_", "/"))
    const cookies = relayCookiesSchema.safeParse(JSON.parse(
      new TextDecoder().decode(Uint8Array.from(decoded, (character) => character.charCodeAt(0))),
    ))
    if (cookies.success) {
      headers.set("Set-Cookie", cookies.data)
    }
  }
  response.headers = headers
}

function form(data: Record<string, unknown>): URLSearchParams {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(data)) {
    if (value !== undefined) {
      params.set(key, value !== null && typeof value === "object" ? JSON.stringify(value) : String(value))
    }
  }
  return params
}

function buildCookies(cookie: Record<string, string>, path: string, android: UpstreamProtocolOptions["android"]) {
  const { clientId, deviceId } = getIdentity()
  const nuid = cookie._ntes_nuid || randomHex(32)
  const cookies = {
    ...cookie,
    os: "android",
    osver: "16",
    appver: android?.appVersion ?? "9.1.65",
    channel: "xiaomi",
    buildver: cookie.buildver || String(Math.floor(Date.now() / 1000)),
    sDeviceId: cookie.sDeviceId || cookie.deviceId || deviceId,
    __remember_me: "true",
    ntes_kaola_ad: "1",
    _ntes_nuid: nuid,
    _ntes_nnid: cookie._ntes_nnid || `${nuid},${Date.now()}`,
    WNMCID: cookie.WNMCID || clientId,
    WEVNSM: cookie.WEVNSM || "1.0.0",
    deviceId: cookie.deviceId || deviceId,
  }
  return path.includes("login") ? cookies : { ...cookies, NMTID: randomHex(16) }
}

async function retrievePublicKey(id: string, signal: AbortSignal): Promise<XeapiPublicKey> {
  const nonce = Array.from({ length: 16 }, () => randomInt(10)).join("")
  const timestamp = String(Date.now())
  const response = await bootstrap.post<WireBody>(
    proxyUrl(new URL("/api/gorilla/anti/crawler/security/key/get", upstreamOrigin)),
    form({
      appVersion: "9.5.61",
      currentKeyVersion: "",
      deviceId: id,
      nonce,
      os: "android",
      requestType: "active",
      signature: await signKeyExchange(timestamp, nonce),
      t1: "",
      t2: "",
      timestamp,
      uid: "",
    }),
    {
      headers: { "Content-Type": contentType, [proxyHeaders.userAgent]: androidUserAgent, [proxyHeaders.cookie]: encodeHeader(serializeCookies({ deviceId: id })) },
      signal,
    },
  )
  const body = keyExchangeSchema.safeParse(await new Response(response.data).json()).data
  if (response.status < 200 || response.status >= 300 || !body ||
      body.data.signature !== await signKeyExchange(body.data.timestamp, nonce)) {
    throw new Error("无效的网易云音乐协议响应")
  }
  return decodeXeapiPublicKey(body.data.encryptedData)
}

async function loadPublicKey(id: string, signal: AbortSignal): Promise<XeapiPublicKey> {
  const cached = keys.get(id)
  if (cached && cached.validUntil > Date.now()) return cached.key
  const key = await retrievePublicKey(id, signal)
  signal.throwIfAborted()
  keys.set(id, { key, validUntil: Date.now() + identityTtlMs })
  return key
}

async function registerGuest(deviceId: string, signal: AbortSignal): Promise<string> {
  const xorKey = "3go8&$8*3*3h0k(2)2"
  const scrambledId = [...deviceId].map((digit, index) =>
    String.fromCharCode(digit.charCodeAt(0) ^ xorKey.charCodeAt(index % xorKey.length)),
  ).join("")
  const signature = btoa(String.fromCharCode(...new Uint8Array(md5.arrayBuffer(scrambledId))))
  const username = btoa(`${deviceId} ${signature}`)
  const request = await prepareRequest("/api/register/anonimous", { username }, { deviceId }, {}, signal)
  const response = await bootstrap.post<WireBody>(request.url, request.params, {
    headers: Object.fromEntries(request.headers),
    signal,
  })
  const result = await decodeResponse(response)
  const cookie = (result.headers as AxiosHeaders).getSetCookie().find((entry) => entry.startsWith("MUSIC_A="))
  const token = parseCookies(cookie).MUSIC_A
  if (result.status !== 200 || !token) throw new Error("网易云音乐访客注册失败")
  return token
}

async function getGuestToken(id: string, signal: AbortSignal): Promise<string> {
  const cached = guests.get(id)
  if (cached && cached.validUntil > Date.now()) return cached.token
  const token = await registerGuest(id, signal)
  signal.throwIfAborted()
  guests.set(id, { token, validUntil: Date.now() + identityTtlMs })
  return token
}

async function prepareRequest(
  path: string,
  input: Record<string, unknown>,
  cookie: Record<string, string>,
  options: UpstreamProtocolOptions,
  signal: AbortSignal,
) {
  const url = new URL("/xeapi/" + path.slice(5), upstreamOrigin)
  const cookies = buildCookies(cookie, path, options.android)
  const headers = new Headers({
    "Content-Type": contentType,
    [proxyHeaders.cookie]: encodeHeader(serializeCookies(cookies)),
    [proxyHeaders.userAgent]: androidUserAgent,
    "X-Client-Enc-State": "ENCRYPTED",
    "x-aeapi": "true",
    "x-deviceid": cookies.deviceId,
    "x-sdeviceid": cookies.sDeviceId,
    "x-os": cookies.os,
    "x-osver": cookies.osver,
    "x-appver": cookies.appver,
    "x-buildver": cookies.buildver,
  })
  if (cookie.MUSIC_U) headers.set("x-music-u", cookie.MUSIC_U)
  if (options.clientIp) headers.set(proxyHeaders.clientIp, options.clientIp)

  const key = await loadPublicKey(cookies.deviceId, signal)
  const params = form(await encodeXeapi(url, form(input), key))
  return { url: proxyUrl(url), headers, params }
}

export async function encodeRequest(
  path: string,
  input: Record<string, unknown>,
  options: UpstreamProtocolOptions,
  signal: AbortSignal,
) {
  if (!/^\/api\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+$/.test(path) ||
      /(?:^|\/)\.{1,2}$/.test(path)) {
    throw new TypeError("无效的网易云音乐 API 地址")
  }
  const cookie = parseCookies(options.cookie)
  if (options.anonymous !== false && !cookie.MUSIC_U && !cookie.MUSIC_A && path !== "/api/register/anonimous") {
    try {
      cookie.MUSIC_A = await getGuestToken(cookie.deviceId || getIdentity().deviceId, signal)
    } catch {
      // Public reads can proceed if guest setup fails.
      signal.throwIfAborted()
    }
  }
  return prepareRequest(path, input, cookie, options, signal)
}

function preserveResourceId(key: string, value: unknown, context?: { source?: string }) {
  // These values may be used as exact decimal IDs in later requests.
  const source = context?.source
  if ((key === "id" || key.endsWith("Id")) && typeof value === "number" && !Number.isSafeInteger(value)
      && source && /^(?:0|[1-9]\d*)$/.test(source)) return source
  return value
}

export async function decodeResponse(
  response: AxiosResponse<WireBody>,
  { preserveResourceIds }: Pick<UpstreamProtocolOptions, "preserveResourceIds"> = {},
  requestedType?: AxiosRequestConfig["responseType"],
): Promise<AxiosResponse<unknown>> {
  decodeCookies(response)
  if (requestedType === "stream") return response
  if (response.status >= 300 && response.status < 400 && (!requestedType || requestedType === "json")) {
    void response.data?.cancel().catch(() => {})
    return { ...response, data: { code: response.status } }
  }
  const body = new Response(response.data, {
    headers: { "Content-Type": String(response.headers["content-type"] ?? "") },
  })
  const relayError = isRelayError(response)
  const buffer = await body.arrayBuffer().catch((error: unknown) => {
    if (relayError) return null
    throw error
  })
  if (buffer === null) return { ...response, data: null }
  if (requestedType === "arraybuffer") return { ...response, data: buffer }
  if (requestedType === "blob") return { ...response, data: new Blob([buffer], { type: body.headers.get("Content-Type") ?? "" }) }
  const bytes = new Uint8Array(buffer)
  const content = new TextDecoder().decode(bytes)
  if (requestedType === "text") return { ...response, data: content }
  const reviver = preserveResourceIds ? preserveResourceId : undefined
  let parsed: unknown
  try {
    parsed = JSON.parse(content, reviver)
  } catch {
    if (relayError) return { ...response, data: null }
    parsed = await decodeXeapiBody(bytes, reviver)
  }
  if (relayError) return { ...response, data: parsed }
  const record = object(parsed)
  const code = Number(record.code)
  if (typeof record.code === "string" && Number.isFinite(code)) record.code = code
  const status = statusAsSuccess.has(code) ? 200 : code || response.status
  return { ...response, status: status >= 100 && status < 600 ? status : 400, data: parsed }
}
