'use client'

import { useCallback, useEffect, useRef, type ReactNode } from "react"
import { useMutation } from "@tanstack/react-query"
import { AudioLines, LogIn, Pause, Play, Radio, RefreshCw, SkipForward, ThumbsDown } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useLibrary } from "@/features/library/library-context"
import { usePlayer } from "@/features/player/player-context"
import { neteaseAxios as axios } from "@/lib/browser-http"
import { getNeteaseCookie, toNeteaseTrack, type NeteaseSong } from "@/lib/netease"
import { PersonalFmContext, usePersonalFm } from "./personal-fm-context"
import { MediaStatus } from "./media-status"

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
      if (!queue.length) throw new Error(result.msg || "私人 FM 暂无可播放歌曲")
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
      if (getSnapshot().mode === "fm") void exitFm()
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
      if (result.code !== 200) throw new Error(result.msg || "无法将歌曲移入私人 FM 垃圾桶")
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
  const { canManageLibrary, isRestoring, openLogin } = useLibrary()
  const player = usePlayer()
  const fm = usePersonalFm()
  const current = player.mode === "fm" ? player.current : undefined
  const active = player.status === "playing" || player.status === "loading"
  return (
    <div className="grid gap-6">
      <h1 className="text-3xl font-semibold">私人 FM</h1>
      {isRestoring ? <MediaStatus pending /> : !canManageLibrary ? (
        <section className="grid max-w-2xl gap-3 rounded-xl border p-6">
          <p className="text-sm text-muted-foreground">登录网易云音乐后收听私人 FM</p>
          <Button className="justify-self-start" onClick={() => openLogin()}><LogIn />登录</Button>
        </section>
      ) : (
        <section className="flex max-w-3xl flex-wrap items-center gap-6 rounded-xl border bg-card p-5 sm:p-7">
          <div className="grid size-32 shrink-0 place-items-center overflow-hidden rounded-xl bg-muted sm:size-48">
            {current?.cover ? <img className="size-full object-cover" alt="" src={current.cover} /> : <Radio className="size-12 text-muted-foreground" />}
          </div>
          <div className="grid min-w-0 flex-1 gap-2">
            {current && <>
              <h2 className="text-2xl font-semibold break-words">{current.title}</h2>
              <p className="text-sm text-muted-foreground">{current.artists.map((artist) => artist.name).join(" / ")}</p>
              {current.album?.name && <p className="text-sm text-muted-foreground">{current.album.name}</p>}
            </>}
            <div className="mt-2 flex flex-wrap gap-2">
              <Button disabled={fm.busy} onClick={() => current ? player.toggle() : fm.refresh()}>
                {current && active ? <Pause /> : <Play />}{current && active ? "暂停" : current ? "播放" : "开始收听"}
              </Button>
              {current && <>
                <Button variant="secondary" disabled={fm.busy} onClick={() => player.next()}><SkipForward />下一首</Button>
                <Button variant="outline" disabled={fm.busy} onClick={fm.trash}><ThumbsDown />不喜欢</Button>
                <Button variant="outline" disabled={fm.busy} onClick={fm.refresh}><RefreshCw />换一批</Button>
                <Button variant="ghost" onClick={() => player.exitFm()}><AudioLines />返回普通播放</Button>
              </>}
            </div>
            <MediaStatus pending={fm.busy} error={fm.error} />
            {current && player.status === "error" && <p role="alert" className="text-sm text-destructive">{player.error}</p>}
          </div>
        </section>
      )}
    </div>
  )
}
