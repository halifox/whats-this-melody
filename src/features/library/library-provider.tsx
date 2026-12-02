import { useEffect, useRef, useState, type ReactNode } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "react-router-dom"
import { NeteaseHttpError, setNeteaseCookie } from "@/lib/netease"
import type { PlayerTrack } from "@/features/player/engine/player"
import { AddToPlaylistDialog } from "./playlist-dialogs"
import { LibraryContext } from "./library-context"
import { LoginDialog } from "./login-dialog"
import { libraryRequest } from "./library-queries"
import { readSavedAccounts, readStoredSession, restoreSession, storeAccounts, storeSession,
  type AccountSession, type LibrarySession } from "./library-session"

const emptyLikes = new Set<string>()
const accountQueryRoots = new Set(["library", "netease", "playlist", "personal-fm"])

function isAccountQuery({ queryKey }: { queryKey: readonly unknown[] }) {
  return typeof queryKey[0] === "string" && accountQueryRoots.has(queryKey[0])
}

export function LibraryProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [session, setSession] = useState(readStoredSession)
  const [accounts, setAccounts] = useState(readSavedAccounts)
  const [isRestoring, setRestoring] = useState(() => !!readStoredSession())
  const [loginMode, setLoginMode] = useState<"login" | "add" | null>(null)
  const [notice, setNotice] = useState("")
  const [addTracks, setAddTracks] = useState<readonly PlayerTrack[] | null>(null)
  const pendingLikes = useRef(new Set<string>())
  const restoreController = useRef<AbortController | null>(null)
  const canManageLibrary = Boolean(session && session.mode !== "uid")
  const likesKey = ["library", session?.profile.id, session?.mode, "likedIds"] as const
  const { data: likedSongIds = emptyLikes } = useQuery({
    queryKey: likesKey, enabled: canManageLibrary && !isRestoring,
    queryFn: async ({ signal }) => {
      const result = await libraryRequest<{ code: number; ids?: (string | number)[] }>(
        "/likelist", { uid: session?.profile.id }, { signal },
      )
      return new Set((result.ids ?? []).map(String))
    },
  })

  useEffect(() => {
    const saved = readStoredSession()
    if (!saved) return
    const controller = new AbortController()
    restoreController.current = controller
    if (saved.mode !== "uid") setNeteaseCookie(saved.cookie)
    void restoreSession(saved, controller.signal).then((updated) => {
      if (controller.signal.aborted) return
      if (updated.mode !== "uid") setNeteaseCookie(updated.cookie)
      storeSession(updated)
      setSession(updated)
      if (updated.mode !== "uid") {
        const savedAccounts = readSavedAccounts()
        const newer = savedAccounts.map((account) => account.profile.id === updated.profile.id ? updated : account)
        storeAccounts(newer)
        setAccounts(newer)
      }
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return
      if (error instanceof NeteaseHttpError && ![301, 401, 403].includes(error.status)) {
        setNotice(error.message)
        return
      }
      if (error instanceof TypeError) {
        setNotice("暂时无法验证登录状态，请检查网络")
        return
      }
      storeSession(null)
      setNeteaseCookie()
      setSession(null)
      setNotice("登录已过期，请重新登录")
      setLoginMode("login")
    }).finally(() => {
      if (!controller.signal.aborted) setRestoring(false)
    })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(""), 4500)
    return () => window.clearTimeout(timer)
  }, [notice])

  function remember(next: AccountSession) {
    const updated = [next, ...readSavedAccounts().filter((account) => account.profile.id !== next.profile.id)].slice(0, 3)
    storeAccounts(updated)
    setAccounts(updated)
  }

  async function activate(next: LibrarySession) {
    restoreController.current?.abort()
    setRestoring(false)
    await queryClient.cancelQueries({ predicate: isAccountQuery })
    queryClient.removeQueries({ predicate: isAccountQuery })
    setNeteaseCookie(next.mode === "uid" ? null : next.cookie)
    storeSession(next)
    setSession(next)
    if (next.mode !== "uid") remember(next)
    setLoginMode(null)
    setNotice("登录成功")
  }

  async function logout() {
    const current = readStoredSession()
    restoreController.current?.abort()
    setRestoring(false)
    await queryClient.cancelQueries({ predicate: isAccountQuery })
    queryClient.removeQueries({ predicate: isAccountQuery })
    setNeteaseCookie()
    storeSession(null)
    if (current && current.mode !== "uid") remember(current)
    setSession(null)
    navigate("/")
    setNotice("已退出登录")
    if (current?.mode !== "uid" && current?.cookie) {
      void libraryRequest("/logout", { cookie: current.cookie }, { noCookie: true }).catch(() => {})
    }
  }

  async function switchAccount(account: AccountSession) {
    try {
      await activate(await restoreSession(account))
      navigate("/")
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "切换账号失败")
    }
  }

  function removeAccount(id: string) {
    const updated = readSavedAccounts().filter((account) => account.profile.id !== id)
    storeAccounts(updated)
    setAccounts(updated)
    setNotice("账号已移除")
  }

  function requireAccount() {
    if (canManageLibrary && !isRestoring) return true
    if (session?.mode === "uid") setNotice("UID 登录仅支持浏览公开歌单")
    else if (!isRestoring) setLoginMode("login")
    return false
  }

  const likeSong = useMutation({
    mutationFn: async ({ id, like, cookie }: { id: string; like: boolean; cookie: string }) => {
      await libraryRequest("/like", { id, like, cookie })
    },
  })

  async function toggleSongLike(songId: number | string) {
    if (!requireAccount() || !session || session.mode === "uid") return
    const id = String(songId)
    const key = `${session.profile.id}:${id}`
    if (pendingLikes.current.has(key)) return
    const like = !queryClient.getQueryData<Set<string>>(likesKey)?.has(id)
    pendingLikes.current.add(key)
    try {
      await likeSong.mutateAsync({ id, like, cookie: session.cookie })
      const current = readStoredSession()
      if (current?.profile.id !== session.profile.id || current.mode === "uid" || current.cookie !== session.cookie) return
      queryClient.setQueryData<Set<string>>(likesKey, (previous) => {
        const updated = new Set(previous)
        if (like) updated.add(id)
        else updated.delete(id)
        return updated
      })
      await queryClient.invalidateQueries({ queryKey: ["library", session.profile.id], predicate: ({ queryKey }) =>
        ["likedTracks", "playlists"].includes(String(queryKey[3])) })
      setNotice(like ? "已添加到我喜欢的音乐" : "已取消喜欢")
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "更新喜欢状态失败")
    } finally {
      pendingLikes.current.delete(key)
    }
  }

  return (
    <LibraryContext value={{
      profile: session?.profile ?? null, mode: session?.mode ?? null, canManageLibrary, isRestoring,
      accounts, likedSongIds, notice, requireAccount, logout, switchAccount, removeAccount, toggleSongLike,
      openAddToPlaylist: (tracks) => {
        if (!requireAccount()) return
        const supported = tracks.filter((track) => track.source === "netease")
        if (!supported.length) setNotice("请选择网易云音乐歌曲")
        else setAddTracks(supported)
      },
      openLogin: (add = false) => setLoginMode(add ? "add" : "login"), showNotice: setNotice,
    }}>
      {children}
      {loginMode && <LoginDialog adding={loginMode === "add"} onClose={() => setLoginMode(null)} onLogin={activate} />}
      {addTracks && <AddToPlaylistDialog tracks={addTracks} close={() => setAddTracks(null)} />}
      {notice && <div role="status" className="fixed bottom-24 left-1/2 z-[70] max-w-[90vw] -translate-x-1/2 rounded-full border bg-popover px-4 py-2 text-sm text-popover-foreground shadow-lg">{notice}</div>}
    </LibraryContext>
  )
}
