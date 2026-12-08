"use client"

import { createContext, useContext, useEffect, useRef, type ReactNode } from "react"
import { useMutation } from "@tanstack/react-query"
import { usePathname } from "next/navigation"
import { PersonalFmView } from "@/features/personal-fm/personal-fm"
import type { PersonalFmControls } from "@/features/personal-fm/personal-fm-context"
import { usePlayer } from "@/features/player/player-context"
import { isQqPath } from "@/lib/music-platform"
import { pageTitles } from "@/lib/page-titles"
import { useQqAccount, useQqLogin } from "./qq-account"
import { qqRequest, qqTracks } from "./qq-api"

const QqFmContext = createContext<PersonalFmControls | null>(null)

export function QqFmProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const { mode, current, getSnapshot, playFm, exitFm, setFmContinuation } = usePlayer()
  const account = useQqAccount(isQqPath(pathname) || (mode === "fm" && current?.source === "qq"))
  const nextPage = useRef<number | undefined>(undefined)
  const request = useRef<AbortController>(null)
  const { mutateAsync, isPending, error } = useMutation({
    mutationFn: async (continuation: boolean) => {
      const before = getSnapshot()
      const page = before.mode === "fm" && before.current?.source === "qq" ? nextPage.current : undefined
      if (!account.signedIn || (continuation && !page)) return
      request.current?.abort()
      const controller = new AbortController()
      request.current = controller
      const result = await qqRequest("user/personal-fm", { page: page ?? 1 }, controller.signal)
      if (controller.signal.aborted || before.playbackId !== getSnapshot().playbackId || before.mode !== getSnapshot().mode) return
      const tracks = qqTracks(result.songs).filter((track) => before.mode !== "fm" || track.id !== before.current?.id || before.current?.source !== "qq")
      if (!tracks.length) throw new Error(`${pageTitles.personalFm}暂无可播放歌曲`)
      const next = Number(result.nextPage)
      nextPage.current = Number.isSafeInteger(next) && next > (page ?? 1) ? next : undefined
      await playFm(tracks[0], tracks)
    },
  })

  useEffect(() => {
    setFmContinuation(account.signedIn ? () => mutateAsync(true) : undefined, "qq")
    return () => setFmContinuation(undefined, "qq")
  }, [account.signedIn, mutateAsync, setFmContinuation])

  useEffect(() => () => {
    request.current?.abort()
    nextPage.current = undefined
    const state = getSnapshot()
    if (state.mode === "fm" && state.current?.source === "qq") void exitFm()
  }, [account.accountId, exitFm, getSnapshot])

  return <QqFmContext.Provider value={{ refresh: () => { void mutateAsync(false).catch(() => undefined) }, busy: isPending, error }}>
    {children}
  </QqFmContext.Provider>
}

export function QqFmPage() {
  const account = useQqAccount()
  const openLogin = useQqLogin()
  const fm = useContext(QqFmContext)
  if (!fm) throw new Error("QqFmProvider is required")
  return <PersonalFmView qq canListen={account.signedIn} restoring={account.isPending} openLogin={openLogin} fm={fm} />
}
