// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { MemoryNavigation } from '../../../tests/support/next-navigation'
import { afterEach, expect, test, vi } from "vitest"
import { fixtureWeapiKey, readNeteaseCookie, stubNeteaseFetch } from "../../../tests/support/netease-fetch"
import { decodeEapiRequest, decodeWeapiRequest } from "../../../tests/support/netease-wire"
import { neteaseSetCookieHeader } from "../../../tests/support/netease-xeapi"
import { AccountControl } from "./library-controls"
import { useLibrary } from "./library-context"
import { LibraryProvider } from "./library-provider"

afterEach(() => {
  cleanup()
  localStorage.clear()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function LikeSong() {
  const { profile, likedSongIds, toggleSongLike, openAddToPlaylist, isRestoring } = useLibrary()
  return <>
    <p>当前账号：{profile?.name}</p>
    <button type="button" aria-pressed={likedSongIds.has("91")} onClick={() => void toggleSongLike("91")}>喜欢歌曲</button>
    {!isRestoring && <button type="button" onClick={() => openAddToPlaylist([{ id: "91", source: "netease", title: "示例歌曲", artists: [] }])}>选择歌曲加入歌单</button>}
  </>
}

function mountLibrary() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryNavigation>
        <LibraryProvider>
          <AccountControl />
          <LikeSong />
        </LibraryProvider>
      </MemoryNavigation>
    </QueryClientProvider>,
  )
}

test("Cookie 登录恢复后可取消喜欢，并随会话发送歌曲操作", async () => {
  const requests: Request[] = []
  const profile = { userId: 19, nickname: "账号甲" }
  stubNeteaseFetch(vi.fn((input: Request) => {
    const url = new URL(input.url)
    requests.push(input)
    switch (url.pathname.split("/").slice(3).join("/")) {
      case "eapi/login/qrcode/unikey": return Response.json({ code: 200, unikey: "qr-fixture" })
      case "weapi/nuser/account/get": return Response.json({ code: 200, profile })
      case "weapi/w/nuser/account/get": return Response.json({ code: 200, profile })
      case "eapi/song/like/get": return Response.json({ code: 200, ids: [91] })
      case "weapi/radio/like": return Response.json({ code: 200 })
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
  const mutation = requests.find((request) => new URL(request.url).pathname.endsWith("/weapi/radio/like"))
  const params = decodeWeapiRequest(new URLSearchParams(await mutation?.text()), fixtureWeapiKey)
  expect(params).toMatchObject({ trackId: "91", like: false })
  expect(mutation?.url).toBe(location.origin + "/api/netease-proxy/weapi/radio/like")
  expect(readNeteaseCookie(mutation)).toContain("MUSIC_U=private-fixture")
  expect(requests.some((request) => new URL(request.url).pathname.endsWith("/weapi/w/nuser/account/get"))).toBe(true)
})

test("扫码轮询和手机号登录通过匿名表单发送敏感字段", async () => {
  const requests = new Map<string, { url: URL; request: Request }>()
  let pendingQrSignal: AbortSignal | undefined
  const profile = { userId: 19, nickname: "账号甲" }
  stubNeteaseFetch(vi.fn(async (input: Request) => {
    const url = new URL(input.url)
    const path = url.pathname.slice("/api/netease-proxy".length)
    if (path === "/eapi/login/qrcode/client/login" && requests.has(path)) {
      pendingQrSignal = input.signal
      return new Promise<Response>((_resolve, reject) => {
        input.signal.addEventListener("abort", () => reject(input.signal.reason), { once: true })
      })
    }
    requests.set(path, { url, request: input })
    switch (path) {
      case "/eapi/login/qrcode/unikey": return Response.json({ code: 200, unikey: "qr+fixture" })
      case "/eapi/login/qrcode/client/login": return Response.json({ code: 802, nickname: "待确认账号" })
      case "/weapi/sms/captcha/verify": return Response.json({ code: 200, data: true })
      case "/weapi/w/login/cellphone": return Response.json({ code: 200 }, { headers: neteaseSetCookieHeader("MUSIC_U=phone-fixture;") })
      case "/weapi/nuser/account/get": return Response.json({ code: 200, profile })
      default: return Response.json({ code: 200 })
    }
  }))

  const user = userEvent.setup()
  mountLibrary()
  await user.click(screen.getByRole("button", { name: "登录" }))
  expect(await screen.findByText("待确认账号", {}, { timeout: 2500 })).toBeTruthy()
  await waitFor(() => expect(pendingQrSignal?.aborted).toBe(false), { timeout: 2000 })
  await user.click(screen.getByRole("tab", { name: "手机号" }))
  expect(pendingQrSignal?.aborted).toBe(true)

  const phone = "15555550100"
  const captcha = "2468"
  await user.type(screen.getByRole("textbox", { name: "手机号" }), phone)
  await user.click(screen.getByRole("button", { name: "获取验证码" }))
  expect(await screen.findByText("验证码已发送")).toBeTruthy()
  await user.type(screen.getByRole("textbox", { name: "验证码" }), captcha)
  await user.click(screen.getByRole("button", { name: /^登录$/ }))
  expect(await screen.findByRole("button", { name: "账号菜单" })).toBeTruthy()

  const expected = {
    "/eapi/login/qrcode/client/login": { key: "qr+fixture" },
    "/weapi/sms/captcha/sent": { cellphone: phone, ctcode: "86" },
    "/weapi/sms/captcha/verify": { cellphone: phone, ctcode: "86", captcha },
    "/weapi/w/login/cellphone": { phone, countrycode: "86", captcha },
  }
  for (const [path, fields] of Object.entries(expected)) {
    const request = requests.get(path)
    expect(request?.url.search).toBe("")
    expect(request?.request.method).toBe("POST")
    expect(request?.request.credentials).toBe("omit")
    expect(request?.request.headers.get("content-type")).toMatch(/^application\/x-www-form-urlencoded/i)
    expect(readNeteaseCookie(request?.request)).not.toContain("MUSIC_U=")
    const body = new URLSearchParams(await request?.request.text())
    const decoded = path.startsWith("/weapi/") ? decodeWeapiRequest(body, fixtureWeapiKey) : decodeEapiRequest(path, body)
    expect(decoded).toMatchObject(fields)
  }
})

test("UID 登录只允许公开读取，并拒绝喜欢歌曲", async () => {
  const requests: URL[] = []
  stubNeteaseFetch(vi.fn((input: Request) => {
    const url = new URL(input.url)
    requests.push(url)
    if (url.pathname.endsWith("eapi/login/qrcode/unikey")) return Response.json({ code: 200, unikey: "qr-fixture" })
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
  expect(requests.some(({ pathname }) => /\/(radio\/like|song\/like\/get)$/.test(pathname))).toBe(false)
})

test("新建歌单后重试添加歌曲时复用已创建的歌单", async () => {
  const profile = { userId: 19, nickname: "账号甲" }
  const created: string[] = []
  const addRequests: Record<string, unknown>[] = []
  localStorage.setItem("music.library.active", JSON.stringify({
    mode: "cookie", profile: { id: "19", name: "账号甲" }, cookie: "MUSIC_U=private-fixture;os=pc;",
    refreshedAt: Date.now(),
  }))
  stubNeteaseFetch(vi.fn(async (input: Request) => {
    const url = new URL(input.url)
    switch (url.pathname.split("/").slice(3).join("/")) {
      case "weapi/w/nuser/account/get": return Response.json({ code: 200, profile })
      case "eapi/song/like/get": return Response.json({ code: 200, ids: [] })
      case "weapi/user/playlist": return Response.json({ code: 200, playlist: [] })
      case "weapi/playlist/create":
        created.push(String(decodeWeapiRequest(new URLSearchParams(await input.text()), fixtureWeapiKey).name))
        return Response.json({ code: 200, playlist: { id: 601 } })
      case "eapi/playlist/manipulate/tracks":
        addRequests.push(decodeEapiRequest("/eapi/playlist/manipulate/tracks", new URLSearchParams(await input.text())))
        return Response.json(addRequests.length === 1 ? { code: 400, message: "暂时无法添加" } : { code: 200 })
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
  expect(addRequests.map(({ pid, trackIds, op }) => [pid, JSON.parse(String(trackIds)), op])).toEqual([
    ["601", ["91"], "add"], ["601", ["91"], "add"],
  ])
})

test("同步另一个标签页的会话，按可见账号发送收藏变更", async () => {
  const profiles = {
    first: { userId: 19, nickname: "账号甲" },
    second: { userId: 27, nickname: "账号乙" },
  }
  const first = {
    mode: "cookie", profile: { id: "19", name: "账号甲" }, cookie: "MUSIC_U=first;os=pc;", refreshedAt: Date.now(),
  }
  const second = {
    mode: "cookie", profile: { id: "27", name: "账号乙" }, cookie: "MUSIC_U=second;os=pc;", refreshedAt: Date.now(),
  }
  const mutations: string[] = []
  const key = "music.library.active"
  localStorage.setItem(key, JSON.stringify(first))
  stubNeteaseFetch(vi.fn(async (input: Request) => {
    const url = new URL(input.url)
    const cookie = readNeteaseCookie(input)
    const profile = cookie.includes("first") ? profiles.first : profiles.second
    if (url.pathname.endsWith("/weapi/w/nuser/account/get")) return Response.json({ code: 200, profile })
    if (url.pathname.endsWith("/eapi/song/like/get")) return Response.json({ code: 200, ids: profile.userId === 19 ? [91] : [] })
    if (url.pathname.endsWith("/weapi/radio/like")) {
      mutations.push(cookie)
      return Response.json({ code: 200 })
    }
    return new Response(null, { status: 404 })
  }))
  const user = userEvent.setup()
  mountLibrary()
  await screen.findByRole("button", { name: "喜欢歌曲", pressed: true })
  expect(screen.getByText("当前账号：账号甲")).toBeTruthy()

  localStorage.setItem(key, JSON.stringify(second))
  await user.click(screen.getByRole("button", { name: "喜欢歌曲", pressed: true }))
  expect(mutations).toEqual([])
  window.dispatchEvent(new StorageEvent("storage", { key, newValue: JSON.stringify(second) }))
  await screen.findByText("当前账号：账号乙")
  await user.click(screen.getByRole("button", { name: "喜欢歌曲", pressed: false }))
  await screen.findByRole("button", { name: "喜欢歌曲", pressed: true })
  expect(mutations).toEqual([expect.stringContaining("MUSIC_U=second")])
})

test("验证登录请求超时时保留上次会话", async () => {
  const key = "music.library.active"
  const saved = {
    mode: "cookie", profile: { id: "19", name: "账号甲" }, cookie: "MUSIC_U=first;os=pc;", refreshedAt: Date.now(),
  }
  localStorage.setItem(key, JSON.stringify(saved))
  const deadline = new AbortController()
  vi.spyOn(AbortSignal, "timeout").mockReturnValueOnce(deadline.signal)
  stubNeteaseFetch(vi.fn((input: Request) => {
    const url = new URL(input.url)
    if (url.pathname.endsWith("/weapi/w/nuser/account/get")) {
      deadline.abort(new DOMException("timeout", "TimeoutError"))
      throw input.signal.reason
    }
    return Response.json({ code: 200, ids: [91] })
  }))

  mountLibrary()
  expect(await screen.findByText("暂时无法验证登录状态，请检查网络")).toBeTruthy()
  expect(screen.getByText("当前账号：账号甲")).toBeTruthy()
  expect(localStorage.getItem(key)).toBe(JSON.stringify(saved))
  expect(screen.queryByRole("dialog", { name: "登录网易云音乐" })).toBeNull()
})

test("上游返回 403 HTML 时保留上次会话", async () => {
  const key = "music.library.active"
  const saved = {
    mode: "cookie", profile: { id: "19", name: "账号甲" }, cookie: "MUSIC_U=first;os=pc;", refreshedAt: Date.now(),
  }
  localStorage.setItem(key, JSON.stringify(saved))
  stubNeteaseFetch((input) => {
    if (new URL(input.url).pathname.endsWith("/weapi/w/nuser/account/get")) {
      return new Response("<html>Access denied</html>", { status: 403, headers: { "Content-Type": "text/html" } })
    }
    return Response.json({ code: 200, ids: [91] })
  })

  mountLibrary()
  expect(await screen.findByText("网易云音乐服务暂不可用")).toBeTruthy()
  expect(screen.getByText("当前账号：账号甲")).toBeTruthy()
  expect(localStorage.getItem(key)).toBe(JSON.stringify(saved))
  expect(screen.queryByRole("dialog", { name: "登录网易云音乐" })).toBeNull()
})
