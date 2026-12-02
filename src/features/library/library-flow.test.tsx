// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryRouter } from "react-router-dom"
import { afterEach, expect, test, vi } from "vitest"
import { AccountControl } from "./library-controls"
import { useLibrary } from "./library-context"
import { LibraryProvider } from "./library-provider"

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
})

function LikeSong() {
  const { likedSongIds, toggleSongLike, openAddToPlaylist, isRestoring } = useLibrary()
  return <>
    <button type="button" aria-pressed={likedSongIds.has("91")} onClick={() => void toggleSongLike("91")}>喜欢歌曲</button>
    {!isRestoring && <button type="button" onClick={() => openAddToPlaylist([{ id: "91", source: "netease", title: "示例歌曲", artists: [] }])}>选择歌曲加入歌单</button>}
  </>
}

function mountLibrary() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <LibraryProvider>
          <AccountControl />
          <LikeSong />
        </LibraryProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

test("Cookie 登录恢复后可取消喜欢，并随会话发送歌曲操作", async () => {
  const requests: URL[] = []
  const profile = { userId: 19, nickname: "账号甲" }
  vi.stubGlobal("fetch", vi.fn(async (input: string) => {
    const url = new URL(input, "https://music.test")
    requests.push(url)
    switch (url.pathname.split("/").slice(3).join("/")) {
      case "login/qr/key": return Response.json({ code: 200, data: { unikey: "qr-fixture" } })
      case "user/account": return Response.json({ code: 200, profile })
      case "login/status": return Response.json({ data: { code: 200, profile } })
      case "likelist": return Response.json({ code: 200, ids: [91] })
      case "like": return Response.json({ code: 200 })
      default: return new Response(null, { status: 404 })
    }
  }))
  const user = userEvent.setup()
  const rendered = mountLibrary()
  await user.click(screen.getByRole("button", { name: "登录" }))
  await user.click(await screen.findByRole("tab", { name: "Cookie" }))
  await user.type(screen.getByLabelText("网易云音乐 Cookie"), "MUSIC_U=private-fixture;")
  await user.click(screen.getByRole("button", { name: /^登录$/ }))
  expect(await screen.findByRole("button", { name: "账号菜单" })).toBeTruthy()
  rendered.unmount()

  mountLibrary()
  await user.click(await screen.findByRole("button", { name: "喜欢歌曲", pressed: true }))
  expect(await screen.findByRole("button", { name: "喜欢歌曲", pressed: false })).toBeTruthy()
  const mutation = requests.find(({ pathname }) => pathname.endsWith("/like"))
  expect(mutation?.searchParams.get("id")).toBe("91")
  expect(mutation?.searchParams.get("like")).toBe("false")
  expect(mutation?.searchParams.get("cookie")).toBe("MUSIC_U=private-fixture;os=pc;")
  expect(requests.some(({ pathname }) => pathname.endsWith("/login/status"))).toBe(true)
})

test("UID 登录只允许公开读取，并拒绝喜欢歌曲", async () => {
  const requests: URL[] = []
  vi.stubGlobal("fetch", vi.fn(async (input: string) => {
    const url = new URL(input, "https://music.test")
    requests.push(url)
    if (url.pathname.endsWith("login/qr/key")) return Response.json({ data: { unikey: "qr-fixture" } })
    return Response.json({ code: 200, profile: { userId: 13, nickname: "公开资料" } })
  }))
  const user = userEvent.setup()
  mountLibrary()
  await user.click(screen.getByRole("button", { name: "登录" }))
  await user.click(await screen.findByRole("tab", { name: "UID" }))
  await user.type(screen.getByLabelText("网易云音乐 UID"), "13")
  await user.click(screen.getByRole("button", { name: /^登录$/ }))
  expect(await screen.findByRole("button", { name: "账号菜单" })).toBeTruthy()

  await user.click(screen.getByRole("button", { name: "喜欢歌曲", pressed: false }))
  expect(await screen.findByText("UID 登录仅支持浏览公开歌单")).toBeTruthy()
  expect(requests.some(({ pathname }) => /\/(like|likelist)$/.test(pathname))).toBe(false)
})

test("新建歌单后重试添加歌曲时复用已创建的歌单", async () => {
  const profile = { userId: 19, nickname: "账号甲" }
  const created: string[] = []
  const addRequests: URLSearchParams[] = []
  localStorage.setItem("music.library.active", JSON.stringify({
    mode: "cookie", profile: { id: "19", name: "账号甲" }, cookie: "MUSIC_U=private-fixture;os=pc;",
    refreshedAt: Date.now(),
  }))
  vi.stubGlobal("fetch", vi.fn(async (input: string, init: RequestInit) => {
    const url = new URL(input, "https://music.test")
    switch (url.pathname.split("/").slice(3).join("/")) {
      case "login/status": return Response.json({ data: { code: 200, profile } })
      case "likelist": return Response.json({ code: 200, ids: [] })
      case "user/playlist": return Response.json({ code: 200, playlist: [] })
      case "playlist/create":
        created.push(url.searchParams.get("name") ?? "")
        return Response.json({ code: 200, playlist: { id: 601 } })
      case "playlist/tracks":
        addRequests.push(new URLSearchParams(String(init.body)))
        return Response.json({ status: 200, body: { code: addRequests.length === 1 ? 500 : 200, message: "暂时无法添加" } })
      default: return new Response(null, { status: 404 })
    }
  }))
  const user = userEvent.setup()
  mountLibrary()
  await user.click(await screen.findByRole("button", { name: "选择歌曲加入歌单" }))
  await user.click(await screen.findByRole("button", { name: "新建歌单" }))
  await user.type(screen.getByLabelText("歌单名称"), "睡前歌曲")
  await user.click(screen.getByRole("button", { name: "保存" }))
  expect((await screen.findByRole("alert")).textContent).toContain("暂时无法添加")
  await user.click(screen.getByRole("button", { name: "重试添加歌曲" }))
  expect(await screen.findByText("已创建歌单")).toBeTruthy()
  expect(created).toEqual(["睡前歌曲"])
  expect(addRequests.map((params) => [params.get("pid"), params.get("tracks"), params.get("op")])).toEqual([
    ["601", "91", "add"], ["601", "91", "add"],
  ])
})
