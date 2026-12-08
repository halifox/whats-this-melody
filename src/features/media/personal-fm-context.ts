import { createContext, useContext } from "react"

export interface PersonalFmControls {
  refresh: () => void
  trash?: () => void
  busy: boolean
  error: Error | null
}

export const PersonalFmContext = createContext<PersonalFmControls | null>(null)

export function usePersonalFm() {
  const context = useContext(PersonalFmContext)
  if (!context) throw new Error("PersonalFmProvider is required")
  return context
}
