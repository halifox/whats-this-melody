import { expect, type Page, type Request } from "@playwright/test"
import { createXeapiKeyResponse, decodeXeapiRequest, neteaseSetCookieHeader, xeapiGuestPath, xeapiKeyPath } from "../support/netease-xeapi"
import { decodeEapiRequest, decodeWeapiRequest } from "../support/netease-wire"

const prefix = "/api/netease-proxy"
const weapiKey = "abcdefghijklmnop"

export type NeteaseFixtureRequest = {
  path: string
  data: Record<string, unknown>
  request: Request
}

export function neteaseRelayPath(path: string): string {
  return prefix + path
}

export async function mountNeteaseFixture(
  page: Page,
  respond: (request: NeteaseFixtureRequest) => object = () => ({ code: 200, data: [] }),
) {
  await page.addInitScript(() => {
    const getRandomValues = Crypto.prototype.getRandomValues
    Crypto.prototype.getRandomValues = function <T extends Parameters<Crypto["getRandomValues"]>[0]>(array: T): T {
      // The upstream RSA private key is unavailable. Fix the test browser's
      // 16-byte WEAPI entropy so the mock can inspect the encrypted payload.
      if (array instanceof Uint8Array && array.length === 16) {
        array.set(Array.from({ length: 16 }, (_, index) => index))
        return array
      }
      return getRandomValues.call(this, array) as T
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
    const data = path.startsWith("/eapi/")
      ? decodeEapiRequest(path, form)
      : path.startsWith("/weapi/")
        ? decodeWeapiRequest(form, weapiKey)
        : Object.fromEntries(decodeXeapiRequest(form))
    if (url.pathname === xeapiGuestPath) {
      await route.fulfill({
        json: { code: 200 },
        headers: neteaseSetCookieHeader("MUSIC_A=browser-guest; Path=/"),
      })
      return
    }
    await route.fulfill({ json: respond({ path, data, request }) })
  })
}
