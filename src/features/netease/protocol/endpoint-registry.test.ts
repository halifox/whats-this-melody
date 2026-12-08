// @vitest-environment node

import { expect, it } from "vitest"

import { accountInterceptors } from "./account"
import { catalogInterceptors } from "./catalog"
import { libraryInterceptors } from "./library"
import { mediaInterceptors } from "./media"
import { requestInterceptors, responseInterceptors } from "./routes"

it("registers every request interceptor without duplicate paths", () => {
  const declaredInterceptors = [
    ...Object.entries(accountInterceptors),
    ...Object.entries(catalogInterceptors),
    ...Object.entries(libraryInterceptors),
    ...Object.entries(mediaInterceptors),
  ]

  expect(requestInterceptors.size).toBe(declaredInterceptors.length)
  for (const [path, interceptor] of declaredInterceptors) {
    expect(requestInterceptors.get(path), path).toBe(interceptor)
  }
  for (const path of responseInterceptors.keys()) {
    expect(requestInterceptors.has(path), path).toBe(true)
  }
})
