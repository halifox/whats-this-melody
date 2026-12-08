import { expect, test, type Page } from "@playwright/test"
import { createToneWav } from "./audio-fixture"
import { mountNeteaseFixture } from "./netease-fixture"

import { decodeQqHeader, encodeQqHeader, qqProxyHeaders } from "../../src/lib/qq-protocol/bridge"

type Params = Record<string, unknown>
const qqPng = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l1sAAAAASUVORK5CYII=", "base64")

async function seedQqAccount(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("music.qq.session", JSON.stringify({
      token: "qq-browser-fixture", expiresAt: Date.now() + 86_400_000, signedInAt: Date.now(),
      credential: { musicid: 42, musickey: "qq-fixture", loginType: 6, nickname: "QQ 测试用户", encryptUin: "fake-uin" },
    }))
  })
}

async function mountQqProxy(page: Page, respond: (method: string, param: Params) => object | undefined = () => undefined) {
  await page.route("**/api/qq-proxy/**", async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    const headers = { [qqProxyHeaders.status]: "200" }
    if (path.endsWith("/tme/trpc/proxy")) {
      return route.fulfill({ headers, json: { code: 0, data: { code: 0, data: { q16: "1234567890123456", q36: "1".repeat(36) } } } })
    }
    if (path.endsWith("/ssl/ptqrshow")) {
      return route.fulfill({ headers: { ...headers, [qqProxyHeaders.cookies]: encodeQqHeader(["qrsig=fixture; Domain=.ptlogin2.qq.com; Path=/"]) }, body: qqPng })
    }
    if (path.endsWith("/ssl/ptqrlogin")) {
      return route.fulfill({ headers, body: "ptuiCB('66','0','','0','waiting','');" })
    }
    if (path.includes("/lyric/")) return route.fulfill({ headers, json: { code: 0, lyric: Buffer.from("[00:00.00]QQ 验收歌词").toString("base64") } })
    const rawQuery = request.headers()[qqProxyHeaders.query]
    const query = new URLSearchParams(rawQuery ? String(decodeQqHeader(rawQuery)) : "")
    const rawBody = request.postData() ?? query.get("data")
    if (!rawBody?.startsWith("{")) return route.fulfill({ headers, json: { code: 0 } })
    const input = JSON.parse(rawBody)
    const reply: Record<string, unknown> = { code: 0 }
    for (const [key, value] of Object.entries(input)) {
      if (key === "comm" || !value || typeof value !== "object") continue
      const rpc = value as { method?: string; param?: Params }
      if (!rpc.method) continue
      const defaults: Record<string, object> = {
        DoSearchForQQMusicLite: { meta: { sum: 0 }, body: { item_song: [] } },
        GetHotkeyForQQMusicMobile: { vec_hotkey: [{ query: "夜曲" }] },
        GetCgiInfo: {},
        GetLoginUserInfo: {},
        CgiGetPlaylistFavInfo: { v_playlist: [], bFinish: true },
        GetSession: { session: { uid: "test-device", sid: "test-sid", vkey: "test-vkey" } },
      }
      reply[key] = { code: 0, data: respond(rpc.method, rpc.param ?? {}) ?? defaults[rpc.method] ?? {} }
    }
    return route.fulfill({ headers, json: reply })
  })
}

function searchData(track: object) {
  return { meta: { sum: 1 }, body: { item_song: [track] } }
}

function playbackData(mid: string, audio: string) {
  const url = new URL(audio)
  return { sip: [url.origin + "/"], midurlinfo: [{ songmid: mid, purl: url.pathname.slice(1), vkey: "test" }] }
}

test("QQ search shortcut and recent playback work inside the QQ sidebar", async ({ page }) => {
  await mountQqProxy(page)
  await page.goto("/qq")
  const navigation = page.getByRole("navigation", { name: "QQ 音乐导航" })
  await expect(navigation).toBeVisible()
  await expect(navigation.getByRole("group", { name: "创建的歌单" })).toHaveCount(0)
  await expect(navigation.getByRole("group", { name: "收藏的歌单" })).toHaveCount(0)
  const search = page.getByRole("searchbox", { name: "搜索 QQ 音乐" })
  await page.keyboard.press("/")
  await expect(search).toBeFocused()
  await search.fill("夜曲")
  await search.press("Enter")
  await expect(page.getByRole("heading", { name: "搜索「夜曲」" })).toBeVisible()
  await navigation.getByRole("link", { name: "最近播放" }).click()
  await expect(page).toHaveURL("/qq/history")
  await expect(page.getByRole("heading", { name: "最近播放" })).toBeVisible()
  await expect(navigation).toBeVisible()
})

test("QQ category and artist views survive refresh and browser back", async ({ page }) => {
  await mountQqProxy(page, (method) => ({
    get_hot_category: { category: [{ group_id: 1, group_name: "曲风", items: [{ item_id: 64, item_name: "轻音乐" }] }] },
    get_category_content: { retcode: 0, content: { total_cnt: 1, v_item: [{ basic: { tid: 201, title: "轻音乐合集" } }] } },
    GetSingerDetail: { singer_list: [{ basic_info: { singer_mid: "0025NhlN2yWrP4", name: "测试歌手" } }] },
    GetAlbumList: { albumList: [{ mid: "003w5X133vYBWj", name: "测试专辑" }] },
  })[method])

  await page.goto("/qq/artist?id=0025NhlN2yWrP4")
  await page.getByRole("navigation", { name: "歌手内容" }).getByRole("link", { name: "专辑", exact: true }).click()
  await expect(page.getByRole("link", { name: "测试专辑", exact: true })).toBeVisible()
  await expect(page).toHaveURL("/qq/artist?id=0025NhlN2yWrP4&tab=albums")
  await page.reload()
  await expect(page.getByRole("link", { name: "测试专辑", exact: true })).toBeVisible()
})

test("QQ mobile login requests a QR through the Axios relay and closes cleanly", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await mountQqProxy(page)
  await page.goto("/qq/library")
  await page.getByRole("button", { name: "打开导航" }).click()
  const drawer = page.getByRole("dialog", { name: "音乐导航", exact: true })
  await drawer.getByRole("button", { name: "登录", exact: true }).click()
  const dialog = page.getByRole("dialog", { name: "登录 QQ 音乐", exact: true })
  await expect(dialog.getByRole("img", { name: "QQ 音乐登录二维码" })).toBeVisible()
  await expect(dialog.getByText("请用手机 QQ扫码", { exact: true })).toBeVisible()
  await dialog.getByRole("button", { name: "关闭", exact: true }).click()
  await expect(dialog).toHaveCount(0)
})

test("QQ sidebar links group account playlists and open their details on desktop and mobile", async ({ page }) => {
  await seedQqAccount(page)
  await mountQqProxy(page, (method) => {
    switch (method) {
      case "GetPlaylistByUin": return { v_playlist: [
        { tid: 51, dirid: 13, dirType: 0, title: "自建验收歌单" },
        { tid: 52, dirId: 201, dirType: 0, title: "我喜欢" },
      ] }
      case "CgiGetPlaylistFavInfo": return { v_list: [{ tid: 53, dirid: 14, title: "收藏验收歌单" }] }
      case "CgiGetDiss": return { songlist: [], total_song_num: 0 }
    }
  })
  await page.route("**/api/qq-proxy/**/fcg_ucc_getcdinfo_byids_cp.fcg", (route) => route.fulfill({
    headers: { [qqProxyHeaders.status]: "200" },
    json: { code: 0, cdlist: [{ dissid: 53, dissname: "收藏验收歌单", songlist: [] }] },
  }))
  await page.goto("/qq/history")
  const navigation = page.getByRole("navigation", { name: "QQ 音乐导航" })
  const created = navigation.getByRole("group", { name: "创建的歌单" })
  const favorites = navigation.getByRole("group", { name: "收藏的歌单" })
  const owned = created.getByRole("link", { name: "自建验收歌单" })
  const saved = favorites.getByRole("link", { name: "收藏验收歌单" })
  await expect(owned).toBeVisible()
  await expect(saved).toHaveAttribute("href", "/qq/playlist?id=53")
  await expect(navigation.getByRole("link", { name: "我喜欢", exact: true })).toHaveCount(1)
  await owned.click()
  await expect(page).toHaveURL(/\/qq\/playlist\?id=51&owned=1&title=/)
  await expect(owned).toHaveAttribute("aria-current", "page")
  await expect(page.getByRole("heading", { name: "自建验收歌单" })).toBeVisible()

  await page.goto("/qq/settings/appearance")
  const showCreated = page.locator('[data-setting-name="创建的歌单"]').getByRole("switch")
  await expect(created).toBeVisible()
  await showCreated.click()
  await expect(created).toHaveCount(0)
  await expect(favorites).toBeVisible()
  await showCreated.click()
  await expect(created).toBeVisible()

  await page.getByRole("button", { name: "收起侧边栏" }).click()
  await expect(created).toHaveCount(0)
  await expect(favorites).toHaveCount(0)
  const discovery = navigation.getByRole("group", { name: "发现音乐", exact: true })
  await expect(discovery.getByText("发现音乐", { exact: true })).toBeHidden()
  await discovery.getByRole("link", { name: "MV", exact: true }).click()
  await expect(page).toHaveURL("/qq/mvs")
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole("button", { name: "打开导航" }).click()
  const drawer = page.getByRole("dialog", { name: "音乐导航", exact: true })
  await drawer.getByRole("link", { name: "收藏验收歌单" }).click()
  await expect(page).toHaveURL("/qq/playlist?id=53")
  await expect(page.getByRole("heading", { name: "收藏验收歌单" })).toBeVisible()
  await expect(drawer).toBeHidden()
})

test("QQ favorites, temporary playlist edits, and audio quality use the account's current state", async ({ page }) => {
  const song = { mid: "00130QSx4Vttvz", id: 97, name: "验收歌曲" }
  const audio = "https://media.qq.test/qq-account-tone.wav"
  const playlist = { tid: 51, dirid: 13, dirType: 0, title: "" }
  let liked = false
  let inPlaylist = false
  const qualityRequests: string[] = []
  await page.route(audio, (route) => route.fulfill({
    contentType: "audio/wav", headers: { "Access-Control-Allow-Origin": "*" }, body: createToneWav(),
  }))
  await seedQqAccount(page)
  await mountQqProxy(page, (method, param) => {
    switch (method) {
      case "GetPlaylistByUin":
        return { v_playlist: playlist.title ? [{ ...playlist, dirId: 13, dirName: playlist.title, uin: 42 }] : [] }
      case "AddPlaylist":
        playlist.title = String(param.dirName)
        return { retCode: 0, result: { tid: 51, dirId: 13 } }
      case "EditPlaylist":
        playlist.title = String(param.dirNewName)
        return { retCode: 0, result: { tid: 51, dirId: 13 } }
      case "uniform_get_Dissinfo":
        return { dirinfo: { tid: 51, dirid: 13, title: playlist.title, desc: "", picurl: "", picurl2: "", tag: [], dir_show: 1 } }
      case "DelPlaylist":
        playlist.title = ""
        return { retCode: 0, result: { tid: 51, dirId: 13, updateTime: 0 } }
      case "CgiGetDiss": {
        const containsTrack = param.dirid === 201 ? liked : inPlaylist
        return { songlist: containsTrack ? [song] : [], total_song_num: Number(containsTrack), hasmore: 0 }
      }
      case "get_song_detail_yqq": return { track_info: song }
      case "IsSongFanByMid": return { m_fan: { [song.mid]: liked } }
      case "AddSonglist":
      case "DelSonglist": {
        const add = method === "AddSonglist"
        if (param.dirId === 201) liked = add
        else inPlaylist = add
        return { retCode: 0, result: { tid: 51, dirId: param.dirId } }
      }
      case "DoSearchForQQMusicLite": return searchData(song)
      case "SRFVipQuery_V2": return { infoMap: { 42: { iVipFlag: 1, HugeVip: 0 } } }
      case "UrlGetVkey": {
        const filenames = Array.isArray(param.filename) ? param.filename : []
        const prefix = String(filenames[0]).slice(0, 4)
        qualityRequests.push(prefix === "F000" ? "flac" : prefix === "M800" ? "320" : "128")
        if (prefix === "M800") return { midurlinfo: [{ songmid: song.mid, purl: "" }] }
        return playbackData(song.mid, audio)
      }
    }
  })

  await page.goto("/qq/library")
  const library = page.locator("#main-content")
  const created = page.getByRole("group", { name: "创建的歌单" })
  await page.getByRole("button", { name: "新建歌单" }).click()
  await page.getByRole("textbox", { name: "歌单名称" }).fill("临时验收歌单")
  await page.getByRole("button", { name: "保存" }).click()
  await expect(library.getByRole("link", { name: "临时验收歌单", exact: true })).toBeVisible()
  await expect(created.getByRole("link", { name: "临时验收歌单", exact: true })).toBeVisible()
  await page.getByRole("button", { name: "改名", exact: true }).click()
  await page.getByRole("textbox", { name: "歌单名称" }).fill("临时歌单已改名")
  await page.getByRole("button", { name: "保存" }).click()
  await expect(created.getByRole("link", { name: "临时歌单已改名", exact: true })).toBeVisible()

  await page.goto("/qq/search/songs?keyword=验收歌曲")
  const actions = page.getByRole("button", { name: "验收歌曲 的 QQ 音乐收藏操作" })
  await actions.click()
  await page.getByRole("button", { name: "添加到我喜欢" }).click()
  await expect.poll(() => liked).toBe(true)
  await expect(page.getByRole("dialog", { name: "验收歌曲", exact: true })).toBeHidden()
  await actions.click()
  await page.getByRole("button", { name: "添加到 临时歌单已改名" }).click()
  await expect.poll(() => inPlaylist).toBe(true)
  await expect(page.getByRole("dialog", { name: "验收歌曲", exact: true })).toBeHidden()

  await page.getByRole("button", { name: "播放 验收歌曲", exact: true }).click()
  await expect.poll(() => qualityRequests.at(-1)).toBe("128")
  const bar = page.getByRole("contentinfo", { name: "播放器" })
  const unlike = bar.getByRole("button", { name: "取消喜欢", exact: true })
  const like = bar.getByRole("button", { name: "喜欢", exact: true })
  await expect(unlike.locator("svg")).not.toHaveCSS("fill", "none")
  await unlike.click()
  await expect(like.locator("svg")).toHaveCSS("fill", "none")
  await expect.poll(() => liked).toBe(false)
  await like.click()
  await expect(unlike.locator("svg")).not.toHaveCSS("fill", "none")
  await expect.poll(() => liked).toBe(true)
  await page.getByRole("button", { name: "账号菜单" }).click()
  await page.getByRole("menuitem", { name: "QQ 音乐设置" }).click()
  await expect(page.getByText("绿钻会员", { exact: true })).toBeVisible()
  const quality = bar.getByRole("combobox", { name: "QQ 音乐播放音质" })
  await expect(bar.getByRole("button", { name: "暂停", exact: true })).toBeVisible()
  await quality.click()
  await page.getByRole("option", { name: "高品质 · MP3 320K", exact: true }).click()
  await expect.poll(() => qualityRequests.at(-1)).toBe("320")
  await expect(page.getByText("QQ 音乐未提供这首歌的所选音质", { exact: true })).toBeVisible()
  await expect(quality.getByText("标准音质 · MP3 128K", { exact: true })).toBeVisible()
  await expect(bar.getByRole("button", { name: "暂停", exact: true })).toBeVisible()
  await quality.click()
  await page.getByRole("option", { name: "无损 · FLAC", exact: true }).click()
  await expect.poll(() => qualityRequests.at(-1)).toBe("flac")
  await expect(page.getByRole("button", { name: "无损 · FLAC", exact: true })).toHaveAttribute("aria-pressed", "true")

  await page.goto("/qq/liked")
  await actions.click()
  await page.getByRole("button", { name: "从我喜欢中移除" }).click()
  await expect.poll(() => liked).toBe(false)
  await expect(page.getByText("暂无内容", { exact: true })).toBeVisible()
  await page.goto("/qq/library")
  await library.getByRole("link", { name: "临时歌单已改名", exact: true }).click()
  await actions.click()
  await page.getByRole("button", { name: "从当前歌单移除" }).click()
  await expect.poll(() => inPlaylist).toBe(false)
  await page.goto("/qq/library")
  await page.getByRole("button", { name: "删除", exact: true }).click()
  await page.getByRole("button", { name: "取消", exact: true }).click()
  await expect(library.getByRole("link", { name: "临时歌单已改名", exact: true })).toBeVisible()
  await page.getByRole("button", { name: "删除", exact: true }).click()
  await page.getByRole("button", { name: "删除歌单", exact: true }).click()
  await expect(page.getByRole("link", { name: "临时歌单已改名", exact: true })).toHaveCount(0)
})

test("shared settings keep the current platform while navigating and reloading", async ({ page }) => {
  await mountNeteaseFixture(page, () => ({ code: 200 }))
  await mountQqProxy(page)

  for (const [platform, sidebar] of [["qq", "QQ 音乐导航"], ["wyy", "音乐导航"]]) {
    const settings = page.getByRole("link", { name: "设置", exact: true })
    const navigation = page.getByRole("navigation", { name: sidebar, exact: true })
    const categories = page.getByRole("navigation", { name: "设置分类" })

    await page.goto(`/${platform}`)
    await settings.click()
    await expect(page).toHaveURL(`/${platform}/settings`)
    await expect(navigation).toBeVisible()
    await expect(settings).toHaveAttribute("aria-current", "page")

    await categories.getByRole("link", { name: "外观" }).click()
    await expect(page).toHaveURL(`/${platform}/settings/appearance`)
    await page.getByRole("searchbox", { name: "搜索设置" }).fill("主题模式")
    await page.getByRole("navigation", { name: "设置搜索结果" }).getByRole("link", { name: /主题模式/ }).click()
    await expect(page).toHaveURL(new RegExp(`/${platform}/settings/appearance\\?focus=`))
    await page.reload()
    await expect(navigation).toBeVisible()
    await expect(categories.getByRole("link", { name: "外观" })).toHaveAttribute("aria-current", "page")
    await page.goBack()
    await page.goBack()
    await page.goBack()
    await expect(page).toHaveURL(`/${platform}`)
  }
})

test("switches the catalog without recreating the shared QQ playback session", async ({ page }) => {
  const mid = "00130QSx4Vttvz"
  const audio = "https://media.qq.test/qq-tone.wav"
  await mountNeteaseFixture(page, () => ({ code: 200 }))
  await page.addInitScript(() => {
    const played: HTMLAudioElement[] = []
    Object.assign(window, { qqPlayedAudio: played })
    window.Audio = new Proxy(window.Audio, {
      construct(Audio, args) {
        const instance = Reflect.construct(Audio, args) as HTMLAudioElement
        played.push(instance)
        return instance
      },
    })
  })
  await page.route(audio, (route) => route.fulfill({
    contentType: "audio/wav", headers: { "Access-Control-Allow-Origin": "*" }, body: createToneWav(),
  }))
  await seedQqAccount(page)
  const track = { mid, id: 97, name: "QQ 验收音轨", singer: [{ name: "QQ 验收歌手" }] }
  await mountQqProxy(page, (method) => {
    if (method === "DoSearchForQQMusicLite") return searchData(track)
    if (method === "get_song_detail_yqq") return { track_info: track }
    if (method === "UrlGetVkey") return playbackData(mid, audio)
  })
  await page.goto("/wyy/search/songs?keyword=验收")
  const title = page.getByText("这是什么旋律", { exact: true })
  const cloud = page.getByRole("button", { name: "切换音乐平台（当前：云朵）" })
  const cloudNavigation = page.getByRole("navigation", { name: "音乐导航", exact: true })
  await expect(cloudNavigation.getByRole("group", { name: "发现音乐", exact: true }).getByRole("link", { name: "MV", exact: true })).toBeVisible()
  await expect(cloudNavigation.getByRole("group", { name: "音乐库", exact: true }).getByRole("link", { name: "最近播放", exact: true })).toBeVisible()
  await expect(title).toBeVisible()
  await expect(page.getByRole("link", { name: "这是什么旋律", exact: true })).toHaveCount(0)
  await expect(cloud.getByText("云朵", { exact: true })).toBeVisible()
  const titleBox = (await title.boundingBox())!
  const switchBox = (await cloud.boundingBox())!
  expect(switchBox.x).toBeGreaterThanOrEqual(titleBox.x + titleBox.width)
  expect(Math.abs(switchBox.y + switchBox.height / 2 - titleBox.y - titleBox.height / 2)).toBeLessThan(1)
  await title.click()
  await expect(page).toHaveURL("/wyy/search/songs?keyword=验收")
  await cloud.press("Enter")
  await expect(page.getByRole("menuitem", { name: "云朵", exact: true })).toHaveAttribute("aria-current", "true")
  await page.getByRole("menuitem", { name: "企鹅", exact: true }).click()
  await expect(page).toHaveURL(/\/qq\/search\/songs\?keyword=/)
  const penguinNavigation = page.getByRole("navigation", { name: "QQ 音乐导航" })
  await expect(penguinNavigation.getByRole("group", { name: "发现音乐", exact: true }).getByRole("link", { name: "MV", exact: true })).toBeVisible()
  await expect(penguinNavigation.getByRole("group", { name: "音乐库", exact: true }).getByRole("link", { name: "最近播放", exact: true })).toBeVisible()
  await expect(page.getByRole("link", { name: "私人 FM", exact: true })).toBeVisible()
  await expect(page.getByRole("link", { name: "播客", exact: true })).toHaveCount(0)
  await page.getByRole("button", { name: "播放 QQ 验收音轨", exact: true }).click()
  const elapsed = (sameElement: boolean) => page.evaluate(({ source, same }) => {
    const view = window as Window & { qqPlayedAudio?: HTMLAudioElement[]; playingBefore?: HTMLAudioElement }
    const playing = view.qqPlayedAudio?.find((item) => !item.paused && item.currentSrc === source)
    if (same && playing !== view.playingBefore) return 0
    view.playingBefore ??= playing
    return playing?.currentTime ?? 0
  }, { source: audio, same: sameElement })
  await expect.poll(() => elapsed(false)).toBeGreaterThan(0.1)
  const bar = page.getByRole("contentinfo", { name: "播放器" })
  const trackInfo = bar.getByRole("button", { name: "打开正在播放" })
  await expect(trackInfo.getByText("QQ 验收歌手", { exact: true })).toBeVisible()
  const searchURL = page.url()
  const beforeQueue = await elapsed(true)
  await trackInfo.click()
  const player = page.getByRole("dialog", { name: "正在播放", exact: true })
  await player.getByRole("link", { name: "播放队列", exact: true }).click()
  await expect(page).toHaveURL("/qq/queue")
  await expect(player).toHaveCount(0)
  await expect(page.getByRole("dialog", { name: "播放队列", exact: true })).toHaveCount(0)
  await expect(page.getByRole("main").getByRole("button", { name: "QQ 验收音轨 QQ 验收歌手", exact: true })).toHaveAttribute("aria-current", "true")
  await expect(page.getByRole("navigation", { name: "QQ 音乐导航" })).toBeVisible()
  await expect.poll(() => elapsed(true)).toBeGreaterThan(beforeQueue)
  await page.goBack()
  await expect(page).toHaveURL(searchURL)
  await expect(player).toHaveCount(0)
  await page.getByRole("button", { name: "切换音乐平台（当前：企鹅）" }).click()
  await page.getByRole("menuitem", { name: "云朵", exact: true }).click()
  await expect(page).toHaveURL(/\/wyy\/search\/songs\?keyword=/)
  await expect.poll(() => elapsed(true)).toBeGreaterThan(0.1)
})

test("QQ catalog navigation renders native keyboard-accessible links without Base UI warnings", async ({ page }) => {
  const warnings = new Set<string>()
  page.on("console", (message) => {
    if (message.text().includes("nativeButton")) warnings.add(message.text())
  })
  await mountQqProxy(page)
  await page.goto("/qq")
  const more = page.getByRole("link", { name: "查看全部", exact: true }).first()
  await expect(more).toBeVisible()
  await expect(more).toHaveAttribute("href", "/qq/playlists")
  await more.focus()
  await more.press("Enter")
  await expect(page).toHaveURL(/\/qq\/playlists$/)
  expect([...warnings]).toEqual([])
  await page.goto("/qq/search")
  await expect(page.getByRole("link", { name: "夜曲", exact: true })).toHaveAttribute("href", /\/qq\/search\/songs\?keyword=/)
  expect([...warnings]).toEqual([])
})
