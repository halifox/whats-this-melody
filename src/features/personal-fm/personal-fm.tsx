'use client'

import { pageTitles } from "@/lib/page-titles"
import { useCallback, useEffect, useRef, type ReactNode } from "react"
import { useMutation } from "@tanstack/react-query"
import { AudioLines, Pause, Play, Radio, RefreshCw, SkipForward, ThumbsDown } from "lucide-react"
import { Card, CardContent, CardDescription, CardFooter, CardTitle } from "@/components/ui/card"
import { Spinner } from "@/components/ui/spinner"
import { Button } from "@/components/ui/button"
import { LibraryAccessView } from "@/features/library/library-access"
import { useLibrary } from "@/features/library/library-context"
import { useCoverVisible } from "@/features/settings/preferences"
import { usePlayer } from "@/features/player/player-context"
import { neteaseAxios as axios } from "@/features/netease/protocol/client"
import { getNeteaseCookie } from "@/features/netease/session"
import { toNeteaseTrack, type NeteaseSong } from "@/features/netease/tracks"
import { PersonalFmContext, usePersonalFm, type PersonalFmControls } from "./personal-fm-context"
import { MediaStatus } from "@/features/media/media-status"

export function PersonalFmProvider({ children }: { children: ReactNode }) {
  const { canManageLibrary, isRestoring, profile, mode: accountMode, openLogin } = useLibrary()
  const access = canManageLibrary && !isRestoring
  const { mode, getSnapshot, playFm, exitFm, setFmContinuation, next, removeAt } = usePlayer()
  const request = useRef<AbortController>(null)

  const { mutateAsync: refresh, isPending: refreshing, error: refreshError } = useMutation({
    mutationFn: async () => {
      request.current?.abort()
      const controller = new AbortController()
      request.current = controller
      const before = getSnapshot()
      const cookie = getNeteaseCookie()
      if (!cookie) return
      const { data: result } = await axios.post<{ code?: number; data?: NeteaseSong[]; msg?: string }>(
        "/personal_fm",
        undefined,
        { params: { cookie, timestamp: Date.now() }, signal: controller.signal },
      )
      if (controller.signal.aborted || getNeteaseCookie() !== cookie) return
      const current = getSnapshot()
      if (before.mode !== current.mode || before.playbackId !== current.playbackId) return
      const queue = [...new Map((result.data ?? []).map((song) => [String(song.id), toNeteaseTrack(song)])).values()]
        .filter((track) => current.mode !== "fm" || track.id !== current.current?.id)
      if (!queue.length) throw new Error(result.msg || `${pageTitles.personalFm}暂无可播放歌曲`)
      await playFm(queue[0], queue)
    },
  })

  useEffect(() => {
    setFmContinuation(access ? refresh : undefined)
    return () => setFmContinuation(undefined)
  }, [access, refresh, setFmContinuation])

  useEffect(() => {
    return () => {
      request.current?.abort()
      const current = getSnapshot()
      if (current.mode === "fm" && current.current?.source !== "qq") void exitFm()
    }
  }, [access, profile?.id, accountMode, exitFm, getSnapshot])

  const { mutate: trash, isPending: trashing, error: trashError } = useMutation({
    mutationFn: async () => {
      const { current, mode, queue, index, playbackId } = getSnapshot()
      const cookie = getNeteaseCookie()
      if (mode !== "fm" || !current || !cookie) return
      const { data: result } = await axios.post<{ code: number; msg?: string }>(
        "/fm_trash",
        undefined,
        { params: { id: current.id, cookie, timestamp: Date.now() } },
      )
      if (result.code !== 200) throw new Error(result.msg || "无法标记为不喜欢")
      const latest = getSnapshot()
      if (latest.mode !== "fm" || latest.playbackId !== playbackId || getNeteaseCookie() !== cookie) return
      // Removing the currently playing track selects the item in its place.
      if (index + 1 < queue.length) {
        const remaining = queue.filter((item) => item !== current)
        await playFm(remaining[index], remaining)
      } else {
        await next()
        const after = getSnapshot()
        const removed = after.queue.indexOf(current)
        if (after.mode === "fm" && after.current !== current && removed >= 0) await removeAt(removed)
      }
    },
  })

  const refreshIfLoggedIn = useCallback(() => {
    if (!access) {
      openLogin()
      return
    }
    void refresh().catch(() => undefined)
  }, [access, openLogin, refresh])

  return (
    <PersonalFmContext.Provider value={{
      refresh: refreshIfLoggedIn,
      trash: () => access ? trash() : openLogin(),
      busy: refreshing || trashing,
      error: (mode === "fm" ? trashError : null) || refreshError,
    }}>
      {children}
    </PersonalFmContext.Provider>
  )
}

export function PersonalFmPage() {
  const { canManageLibrary, isRestoring, mode, openLogin } = useLibrary()
  const fm = usePersonalFm()
  return <PersonalFmView canListen={canManageLibrary} restoring={isRestoring} openLogin={openLogin} uidOnly={mode === "uid"} fm={fm} />
}

export function PersonalFmView({ canListen, restoring, openLogin, uidOnly, fm, qq = false }: {
  canListen: boolean; restoring: boolean; openLogin: () => void; uidOnly?: boolean
  fm: PersonalFmControls; qq?: boolean
}) {
  const player = usePlayer()
  const showCover = useCoverVisible("personalFM")
  const current = player.mode === "fm" && (player.current?.source === "qq") === qq ? player.current : undefined
  const active = player.status === "playing" || player.status === "loading"
  return (
    <LibraryAccessView title={pageTitles.personalFm} pending={restoring} signedIn={canListen} openLogin={openLogin} uidOnly={uidOnly}>
      {fm.busy && <p role="status" className="sr-only">正在更新{pageTitles.personalFm}</p>}
      <Card className="max-w-3xl">
        {current && <CardContent className="flex min-w-0 items-center gap-3 sm:gap-5">
          {showCover && <div className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-xl bg-muted sm:size-48">
            {current.cover ? <img width={192} height={192} decoding="async" className="size-full object-cover" alt="" src={current.cover} /> : <Radio className="size-1/3 text-muted-foreground" />}
          </div>}
          <div className="min-w-0 flex-1 wrap-anywhere">
            <CardTitle className="[overflow-wrap:anywhere]"><h2>{current.title}</h2></CardTitle>
            <CardDescription>{current.artists.map((artist) => artist.name).join(" / ")}</CardDescription>
            {current.album?.name && <CardDescription>{current.album.name}</CardDescription>}
          </div>
        </CardContent>}
        {(fm.error || (current && player.status === "error")) && (
          <CardContent className="grid min-w-0 grid-cols-1 gap-2">
            <MediaStatus pending={fm.busy} error={fm.error} />
            {current && player.status === "error" && <MediaStatus error={new Error(player.error)} />}
          </CardContent>
        )}
        <CardFooter className={current || fm.error ? "flex-wrap gap-2" : "flex-wrap gap-2 border-t-0 bg-transparent pt-0"}>
          <Button disabled={fm.busy} onClick={() => current ? player.toggle() : fm.refresh()}>
            {fm.busy ? <Spinner data-icon="inline-start" /> : current && active ? <Pause data-icon="inline-start" /> : <Play data-icon="inline-start" />}{current && active ? "暂停" : current ? "播放" : "开始收听"}
          </Button>
          {current && <>
            <Button variant="secondary" disabled={fm.busy} onClick={() => player.next()}><SkipForward data-icon="inline-start" />下一首</Button>
            {fm.trash && <Button variant="outline" disabled={fm.busy} onClick={fm.trash}><ThumbsDown data-icon="inline-start" />不喜欢</Button>}
            <Button variant="outline" disabled={fm.busy} onClick={fm.refresh}><RefreshCw data-icon="inline-start" />换一批</Button>
            <Button variant="ghost" onClick={() => player.exitFm()}><AudioLines data-icon="inline-start" />返回普通播放</Button>
          </>}
        </CardFooter>
      </Card>
    </LibraryAccessView>
  )
}
