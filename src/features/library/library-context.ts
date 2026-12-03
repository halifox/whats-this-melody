import { createContext, useContext } from "react"
import type { PlayerTrack } from "@/features/player/engine/player"
import type { AccountSession, LibraryProfile, LoginMode } from "./library-session"

export type NoticeType = "success" | "error" | "info" | "warning"

export interface LibraryContextValue {
  profile: LibraryProfile | null
  mode: LoginMode | null
  canManageLibrary: boolean
  isRestoring: boolean
  accounts: AccountSession[]
  likedSongIds: Set<string>
  notice: string
  openLogin: (newAccount?: boolean) => void
  logout: () => Promise<void>
  switchAccount: (account: AccountSession) => Promise<void>
  removeAccount: (id: string) => void
  toggleSongLike: (id: string | number) => Promise<void>
  openAddToPlaylist: (tracks: readonly PlayerTrack[], returnFocus?: HTMLElement | null) => void
  getActiveAccount: () => AccountSession | null
  requireAccount: () => boolean
  showNotice: (message: string, type?: NoticeType) => void
}

export const LibraryContext = createContext<LibraryContextValue | null>(null)

export function useLibrary() {
  const context = useContext(LibraryContext)
  if (!context) throw new Error("LibraryProvider is required")
  return context
}
