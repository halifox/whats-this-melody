export const qqProxyPath = "/api/qq-proxy/"
export const qqProxyHeaders = {
  request: "x-qq-upstream-headers",
  query: "x-qq-upstream-query",
  cookies: "x-qq-upstream-cookies",
  response: "x-qq-upstream-headers",
  status: "x-qq-upstream-status",
  location: "x-qq-upstream-location",
  error: "x-qq-relay-error",
}

export const qqUpstreamResponseHeaders = ["Date", "Retry-After", "Content-Length"] as const

export function encodeQqHeader(value: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify(value))
  return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""))
    .replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")
}

export function decodeQqHeader(value: string): unknown {
  const binary = atob(value.replaceAll("-", "+").replaceAll("_", "/"))
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0))))
}
