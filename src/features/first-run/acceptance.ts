export const FIRST_RUN_STORAGE_KEY = "music.first-run.accepted-version"
export const FIRST_RUN_VERSION = "1"

export function hasAcceptedFirstRun() {
  try {
    return window.localStorage.getItem(FIRST_RUN_STORAGE_KEY) === FIRST_RUN_VERSION
  } catch {
    return false
  }
}

export function acceptFirstRun() {
  try {
    window.localStorage.setItem(FIRST_RUN_STORAGE_KEY, FIRST_RUN_VERSION)
  } catch {
    // Acceptance still applies to the current open page when storage is unavailable.
  }
}
