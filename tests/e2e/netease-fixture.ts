import { expect, type Page, type Request } from "@playwright/test"
import { createXeapiKeyResponse, decodeXeapiRequest, neteaseSetCookieHeader, xeapiGuestPath, xeapiKeyPath } from "../support/netease-xeapi"

const prefix = "/api/netease-proxy"

export type NeteaseFixtureRequest = {
  path: string
  data: Record<string, string>
  request: Request
}

export function neteaseRelayPath(path: string): string {
  return prefix + path
}

export async function mountNeteaseFixture(
  page: Page,
  respond: (request: NeteaseFixtureRequest) => object | Promise<object> = () => ({ code: 200, data: [] }),
  { fresh = false } = {},
) {
  if (!fresh) await page.addInitScript(() => {
    if (window.top === window && location.protocol.startsWith('http') && !localStorage.getItem('music.agreement.version')) {
      localStorage.setItem('music.agreement.version', 'v2.0')
    }
  })
  await page.route("**/api/netease-proxy/**", async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname.slice(prefix.length)
    expect(request.method()).toBe("POST")
    expect(request.headers()["content-type"]).toMatch(/^application\/x-www-form-urlencoded\b/i)
    expect(url.searchParams.has("cookie")).toBe(false)
    const form = new URLSearchParams(request.postData() ?? "")
    if (url.pathname === xeapiKeyPath) {
      await route.fulfill({ json: createXeapiKeyResponse(form) })
      return
    }
    expect(path).toMatch(/^\/xeapi\//)
    expect(request.headers()["x-os"]).toBe("android")
    expect(request.headers()["x-client-enc-state"]).toBe("ENCRYPTED")
    const data = Object.fromEntries(decodeXeapiRequest(form))
    if (url.pathname === xeapiGuestPath) {
      await route.fulfill({
        json: { code: 200 },
        headers: neteaseSetCookieHeader("MUSIC_A=browser-guest; Path=/"),
      })
      return
    }
    await route.fulfill({ json: await respond({ path, data, request }) })
  })
}
