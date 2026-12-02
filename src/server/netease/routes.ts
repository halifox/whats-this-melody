import { accountEndpoints } from "./account"
import { catalogEndpoints } from "./catalog"
import type { Endpoint } from "./endpoint"
import { libraryEndpoints } from "./library"
import { mediaEndpoints } from "./media"

export const neteaseEndpoints = new Map<string, Endpoint>(
  [
    ...Object.entries(accountEndpoints),
    ...Object.entries(catalogEndpoints),
    ...libraryEndpoints,
    ...mediaEndpoints,
  ],
)
