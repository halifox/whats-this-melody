// @vitest-environment node

import { expect, it } from "vitest"

import { accountEndpoints } from "./account"
import { catalogEndpoints } from "./catalog"
import { libraryEndpoints } from "./library"
import { mediaEndpoints } from "./media"
import { neteaseEndpoints } from "./routes"

it("registers every endpoint group without duplicate paths", () => {
  const declaredEndpoints = [
    ...Object.entries(accountEndpoints),
    ...Object.entries(catalogEndpoints),
    ...libraryEndpoints,
    ...mediaEndpoints,
  ]

  expect(neteaseEndpoints.size).toBe(declaredEndpoints.length)
  for (const [path, endpoint] of declaredEndpoints) {
    expect(neteaseEndpoints.get(path), path).toBe(endpoint)
  }
})
