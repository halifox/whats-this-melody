import { neteaseAxios as axios } from "@/features/netease/protocol/client"
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { useRouter } from "next/navigation"
import { toast } from "@/components/ui/toast"
import { NeteaseHttpError, setNeteaseCookie } from "@/features/netease/session"
import type { PlayerTrack } from "@/features/player/engine/player"
import { AddToPlaylistDialog } from "./playlist-dialogs"
import { LibraryContext, type NoticeType } from "./library-context"
import { LoginDialog } from "./login-dialog"
import { LibrarySessionExpiredError, libraryAccountsKey, librarySessionKey, readSavedAccounts, readStoredSession,
  restoreSession, storeAccounts, storeSession, type AccountSession, type LibrarySession } from "./library-session"

const emptyLikes = new Set<string>()
const accountQueryRoots = new Set([
  "library", "netease", "playlist", "personal-fm", "comments", "comment-track",
  "video", "video-stats", "video-stream", "radio-detail", "radio-programs",
])

function isAccountQuery({ queryKey }: { queryKey: readonly unknown[] }) {
  return typeof queryKey[0] === "string" && accountQueryRoots.has(queryKey[0])
}

function sessionCookie(session: LibrarySession | null) {
  return session && session.mode !== "uid" ? session.cookie : null
}

function sameSession(left: LibrarySession | null, right: LibrarySession | null) {
  return left?.profile.id === right?.profile.id && left?.mode === right?.mode && sessionCookie(left) === sessionCookie(right)
}

async function fetchLikes(account: AccountSession, signal?: AbortSignal) {
  const { data: result } = await axios.get<{ ids?: (string | number)[] }>("/likelist", {
    params: { uid: account.profile.id, cookie: account.cookie, timestamp: Date.now() },
    signal, netease: { checkCode: "library" },
  })
  return new Set((result.ids ?? []).map(String))
}

export function LibraryProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const router = useRouter()
  const [session, setSession] = useState(() => {
    const stored = readStoredSession()
    setNeteaseCookie(sessionCookie(stored))
    return stored
  })
  const [accounts, setAccounts] = useState(readSavedAccounts)
  const [isRestoring, setRestoring] = useState(() => !!readStoredSession())
  const [loginMode, setLoginMode] = useState<"login" | "add" | null>(null)
  const [notice, setNoticeText] = useState("")
  const showNotice = useCallback((message: string, type: NoticeType = "info") => {
    setNoticeText(message)
    toast.add({ title: message, type, timeout: 4500 })
  }, [])
  const [addToPlaylist, setAddToPlaylist] = useState<{ tracks: readonly PlayerTrack[]; returnFocus?: HTMLElement | null } | null>(null)
  const pendingLikes = useRef(new Set<string>())
  const active = useRef(session)
  const pendingSession = useRef<AbortController | null>(null)
  const revision = useRef(0)
  const canManageLibrary = Boolean(session && session.mode !== "uid") && !isRestoring
  const likesKey = ["library", session?.profile.id, session?.mode, "likedIds"] as const
  const { data: likedSongIds = emptyLikes } = useQuery({
    queryKey: likesKey, enabled: canManageLibrary,
    queryFn: ({ signal }) => session && session.mode !== "uid" ? fetchLikes(session, signal) : emptyLikes,
  })

  const applySession = useCallback(async (next: LibrarySession | null, persist: boolean) => {
    const turn = ++revision.current
    pendingSession.current?.abort()
    active.current = next
    setNeteaseCookie()
    setRestoring(true)
    setLoginMode(null)
    setAddToPlaylist(null)
    await queryClient.cancelQueries({ predicate: isAccountQuery })
    if (turn !== revision.current) return false
    queryClient.removeQueries({ predicate: isAccountQuery })
    if (persist) storeSession(next)
    setNeteaseCookie(sessionCookie(next))
    setSession(next)
    setRestoring(false)
    return true
  }, [queryClient])

  useEffect(() => {
    function synchronize(event: StorageEvent) {
      if (event.key === librarySessionKey || event.key === null) {
        const stored = readStoredSession()
        if (!sameSession(active.current, stored)) void applySession(stored, false)
      }
      if (event.key === libraryAccountsKey || event.key === null) setAccounts(readSavedAccounts())
    }

    window.addEventListener("storage", synchronize)
    const saved = active.current
    const controller = new AbortController()
    pendingSession.current = controller

    if (saved) void restoreSession(saved, controller.signal).then(async (updated) => {
      if (controller.signal.aborted) return
      const stored = readStoredSession()
      if (!sameSession(saved, stored)) {
        await applySession(stored, false)
        return
      }
      active.current = updated
      storeSession(updated)
      setNeteaseCookie(sessionCookie(updated))
      setSession(updated)
      if (updated.mode !== "uid") {
        const newer = readSavedAccounts().map((account) => account.profile.id === updated.profile.id ? updated : account)
        storeAccounts(newer)
        setAccounts(newer)
      }
    }).catch(async (error: unknown) => {
      if (controller.signal.aborted) return
      const isExpired = error instanceof LibrarySessionExpiredError
        || error instanceof NeteaseHttpError && [301, 401, 403].includes(error.status)
      if (!isExpired) {
        showNotice(error instanceof NeteaseHttpError ? error.message : "暂时无法验证登录状态，请检查网络", "error")
        return
      }
      const stored = readStoredSession()
      if (!sameSession(saved, stored)) {
        await applySession(stored, false)
        return
      }
      if (await applySession(null, true)) {
        showNotice("登录已过期，请重新登录", "warning")
        setLoginMode("login")
      }
    }).finally(() => {
      if (!controller.signal.aborted) setRestoring(false)
    })
    return () => {
      window.removeEventListener("storage", synchronize)
      controller.abort()
    }
  }, [applySession, showNotice])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNoticeText(""), 4500)
    return () => window.clearTimeout(timer)
  }, [notice])

  function remember(next: AccountSession) {
    const updated = [next, ...readSavedAccounts().filter((account) => account.profile.id !== next.profile.id)].slice(0, 3)
    storeAccounts(updated)
    setAccounts(updated)
  }

  async function activate(next: LibrarySession) {
    if (!(await applySession(next, true))) return
    if (next.mode !== "uid") remember(next)
    showNotice("登录成功", "success")
  }

  async function logout() {
    const current = active.current
    if (!sameSession(current, session) || !sameSession(current, readStoredSession())) return
    if (!(await applySession(null, true))) return
    if (current && current.mode !== "uid") {
      remember(current)
      void axios.get("/logout", {
        params: { cookie: current.cookie, timestamp: Date.now() }, netease: { noCookie: true, checkCode: "library" },
      }).catch(() => {})
    }
    router.push("/wyy")
    showNotice("已退出登录", "success")
  }

  async function switchAccount(account: AccountSession) {
    pendingSession.current?.abort()
    const controller = new AbortController()
    pendingSession.current = controller
    const previous = active.current
    setRestoring(true)
    try {
      const next = await restoreSession(account, controller.signal)
      if (controller.signal.aborted || !sameSession(previous, readStoredSession())) return
      await activate(next)
      router.push("/wyy")
    } catch (error) {
      if (!controller.signal.aborted) showNotice(error instanceof Error ? error.message : "切换账号失败", "error")
    } finally {
      if (!controller.signal.aborted) setRestoring(false)
    }
  }

  function removeAccount(id: string) {
    const updated = readSavedAccounts().filter((account) => account.profile.id !== id)
    storeAccounts(updated)
    setAccounts(updated)
    showNotice("账号已移除", "success")
  }

  function getActiveAccount() {
    return session && session.mode !== "uid" && canManageLibrary
      && sameSession(session, active.current) && sameSession(session, readStoredSession())
      ? session : null
  }

  function requireAccount() {
    if (getActiveAccount()) return true
    if (session?.mode === "uid") showNotice("UID 登录仅支持浏览公开歌单", "info")
    else if (!isRestoring && !session) setLoginMode("login")
    return false
  }

  async function toggleSongLike(songId: number | string) {
    if (!requireAccount()) return
    const account = getActiveAccount()
    if (!account) return
    const id = String(songId)
    const key = `${account.profile.id}:${id}`
    if (pendingLikes.current.has(key)) return
    pendingLikes.current.add(key)
    try {
      const ids = queryClient.getQueryData<Set<string>>(likesKey)
        ?? await queryClient.fetchQuery<Set<string>>({ queryKey: likesKey, queryFn: ({ signal }) => fetchLikes(account, signal) })
      if (!sameSession(account, active.current) || !sameSession(account, readStoredSession())) return
      const like = !ids.has(id)
      await axios.get("/like", {
        params: { id, like, cookie: account.cookie, timestamp: Date.now() }, netease: { checkCode: "library" },
      })
      if (!sameSession(account, active.current)) return
      queryClient.setQueryData<Set<string>>(likesKey, (previous) => {
        const updated = new Set(previous)
        if (like) updated.add(id)
        else updated.delete(id)
        return updated
      })
      await queryClient.invalidateQueries({ queryKey: ["library", account.profile.id], predicate: ({ queryKey }) =>
        ["likedTracks", "playlists"].includes(String(queryKey[3])) })
      showNotice(like ? "已添加到我喜欢的音乐" : "已取消喜欢", "success")
    } catch (error) {
      if (sameSession(account, active.current)) showNotice(error instanceof Error ? error.message : "更新喜欢状态失败", "error")
    } finally {
      pendingLikes.current.delete(key)
    }
  }

  return (
    <LibraryContext value={{
      profile: session?.profile ?? null, mode: session?.mode ?? null, canManageLibrary, isRestoring,
      accounts, likedSongIds, notice, requireAccount, getActiveAccount, logout, switchAccount, removeAccount, toggleSongLike,
      openAddToPlaylist: (tracks, returnFocus) => {
        if (!requireAccount()) return
        const supported = tracks.filter((track) => track.source === "netease")
        if (!supported.length) showNotice("请选择网易云音乐歌曲", "info")
        else setAddToPlaylist({ tracks: supported, returnFocus })
      },
      openLogin: (add = false) => setLoginMode(add ? "add" : "login"), showNotice,
    }}>
      <Fragment key={session ? `${session.mode}:${session.profile.id}` : "anonymous"}>{children}</Fragment>
      {loginMode && <LoginDialog adding={loginMode === "add"} onClose={() => setLoginMode(null)} onLogin={activate} />}
      {addToPlaylist && <AddToPlaylistDialog {...addToPlaylist} close={() => setAddToPlaylist(null)} />}
    </LibraryContext>
  )
}
