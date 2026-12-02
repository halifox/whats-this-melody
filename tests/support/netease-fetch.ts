import { webcrypto } from "node:crypto"
import { vi } from "vitest"

import { neteaseBootstrapFixture } from "./netease-xeapi"

export const fixtureWeapiKey = "aaaaaaaaaaaaaaaa"

export function stubNeteaseFetch(handle: (request: Request) => Response | Promise<Response>) {
  vi.stubGlobal("crypto", {
    subtle: webcrypto.subtle,
    getRandomValues: (bytes: Uint8Array) => bytes.fill(0),
  })
  vi.stubGlobal("fetch", async (request: Request) => {
    return await neteaseBootstrapFixture(request) ?? handle(request)
  })
}

export function readNeteaseCookie(request?: Request): string {
  return Buffer.from(request?.headers.get("x-netease-cookie") ?? "", "base64url").toString()
}
