export const upstreamOrigin = "https://interface3.music.163.com"
export const routePrefix = "/api/netease-proxy"

export const proxyHeaders = {
  cookie: "x-netease-cookie",
  error: "x-netease-proxy-error",
  setCookie: "x-netease-set-cookie",
  userAgent: "x-netease-user-agent",
  clientIp: "x-netease-client-ip",
  referer: "x-netease-referer",
} as const
