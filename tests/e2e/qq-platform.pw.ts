import { expect, test, type Page } from "@playwright/test"
import { createToneWav } from "./audio-fixture"
import { mountNeteaseFixture } from "./netease-fixture"

import { decodeQqHeader, encodeQqHeader, qqProxyHeaders } from "../../src/features/qq/protocol/bridge"

type Params = Record<string, unknown>
const qqPng = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l1sAAAAASUVORK5CYII=", "base64")

async function seedQqAccount(page: Page, nickname = "QQ 测试用户") {
  await page.addInitScript((nickname) => {
    localStorage.setItem("music.qq.session", JSON.stringify({
      token: "qq-browser-fixture", expiresAt: Date.now() + 86_400_000, signedInAt: Date.now(),
      credential: { musicid: 42, musickey: "qq-fixture", loginType: 6, nickname, encryptUin: "fake-uin" },
    }))
  }, nickname)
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

test("QQ home greets the same account nickname as the sidebar", async ({ page }) => {
  const nickname = "企鹅测试用户"
  await page.clock.setFixedTime(new Date(2026, 11, 8, 20))
  await mountQqProxy(page, (method) => method === "GetLoginUserInfo" ? { info: { nick: nickname } } : undefined)

  await page.goto("/qq")
  const heading = page.getByRole("heading", { level: 1 })
  await expect(heading).toHaveText("晚上好")

  await seedQqAccount(page, "")
  await page.reload()
  const accountMenu = page.getByRole("button", { name: "账号菜单" })
  await expect(accountMenu.getByText(nickname, { exact: true })).toBeVisible()
  await expect(heading).toHaveText(`晚上好，${nickname}`)

  await accountMenu.click()
  await page.getByRole("menuitem", { name: "退出登录", exact: true }).click()
  await page.getByRole("alertdialog").getByRole("button", { name: "退出登录", exact: true }).click()
  await expect(heading).toHaveText("晚上好")
})

test("QQ search shortcut and recent playback work inside the QQ sidebar", async ({ page }) => {
  await mountQqProxy(page)
  await page.goto("/qq")
  const navigation = page.getByRole("navigation", { name: "QQ 音乐导航" })
  await expect(navigation).toBeVisible()
  const search = page.getByRole("combobox", { name: "搜索 QQ 音乐" })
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

test("QQ and NetEase show up to twenty compact hot searches", async ({ page }) => {
  const keywords = Array.from({ length: 30 }, (_, index) => `热搜词 ${index + 1}`)
  await mountNeteaseFixture(page, ({ path }) => path.endsWith("/hotsearchlist/get")
    ? { code: 200, data: keywords.map((searchWord) => ({ searchWord, score: 1234 })) }
    : { code: 200, data: [] })
  await mountQqProxy(page, (method) => method === "GetHotkeyForQQMusicMobile"
    ? { vec_hotkey: keywords.map((query, index) => ({ query, description: index === 0 ? "新歌" : "正在热搜" })) }
    : undefined)

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/wyy")
  await page.getByRole("combobox", { name: "搜索音乐" }).click()
  const list = page.getByRole("listbox", { name: "搜索建议" })
  const options = list.getByRole("option")
  await expect(options).toHaveCount(20)
  const rowHeight = await options.first().evaluate((row) => row.getBoundingClientRect().height)

  await page.goto("/qq")
  const search = page.getByRole("combobox", { name: "搜索 QQ 音乐" })
  await search.click()
  await expect(options).toHaveCount(20)
  await expect(list.getByText("正在热搜", { exact: true })).toHaveCount(0)
  await expect(options.first().getByText("新歌", { exact: true })).toBeVisible()
  await expect(options.first()).toHaveText("1热搜词 1新歌")
  await expect(options.last()).toHaveText("20热搜词 20")
  for (const option of [options.first(), options.nth(1)]) {
    expect(await option.evaluate((row) => row.getBoundingClientRect().height)).toBe(rowHeight)
  }

  await page.setViewportSize({ width: 390, height: 550 })
  await options.last().click()
  await expect(page).toHaveURL(/\/qq\/search\/songs\?keyword=/)
  await expect(search).toHaveValue("热搜词 20")
})

for (const width of [390, 1440]) {
  test(`QQ guests can use every sidebar entry at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await mountQqProxy(page)
    await page.goto("/qq")

    const mobile = width === 390
    const drawer = page.getByRole("dialog", { name: "音乐导航", exact: true })
    const navigation = page.getByRole("navigation", { name: "QQ 音乐导航" })
    const main = page.locator("#main-content")
    const prompt = main.locator("[data-login-required]")
    const login = page.getByRole("dialog", { name: "登录 QQ 音乐", exact: true })
    const entries = [
      ["为我推荐", "/qq"], ["歌单广场", "/qq/playlists"], ["排行榜", "/qq/toplists"],
      ["最新音乐", "/qq/new"], ["歌手", "/qq/artists"], ["MV", "/qq/mvs"],
      ["每日推荐", "/qq/daily", true], ["私人漫游", "/qq/fm", true],
      ["我喜欢的音乐", "/qq/liked", true], ["我的收藏", "/qq/library", true],
      ["我的云盘", "/qq/cloud", true], ["最近播放", "/qq/history"],
    ] as const

    for (const [label, path, requiresLogin] of entries) {
      if (mobile) await page.getByRole("button", { name: "打开导航" }).click()
      const link = navigation.getByRole("link", { name: label, exact: true })
      await expect(link).toBeVisible()
      await link.click()
      await expect(page).toHaveURL(path)
      if (path !== "/qq") await expect(main.getByRole("heading", { name: label, exact: true, level: 1 })).toBeVisible()
      if (mobile) await expect(drawer).toHaveCount(0)
      else await expect(link).toHaveAttribute("aria-current", "page")
      if (requiresLogin) {
        await expect(prompt).toHaveAttribute("data-slot", "card")
        await expect(prompt.getByText("登录后即可查看", { exact: true })).toBeVisible()
        await prompt.getByRole("button", { name: "登录", exact: true }).click()
        await expect(login).toBeVisible()
        await login.getByRole("button", { name: "关闭", exact: true }).click()
      } else {
        await expect(prompt).toHaveCount(0)
      }
    }

    if (mobile) await page.getByRole("button", { name: "打开导航" }).click()
    const created = navigation.getByRole("group", { name: "创建的歌单", exact: true })
    const saved = navigation.getByRole("group", { name: "收藏的歌单", exact: true })
    await expect(created).toBeVisible()
    await expect(saved).toBeVisible()
    await expect(created.getByRole("link")).toHaveCount(0)
    await expect(saved.getByRole("link")).toHaveCount(0)
    await created.getByRole("button", { name: "新建歌单", exact: true }).click()
    if (mobile) await expect(drawer).toHaveCount(0)
    await expect(login).toBeVisible()
    await expect(page.getByRole("dialog", { name: "新建歌单", exact: true })).toHaveCount(0)
  })
}

test("QQ account, owned playlists, and the add-to-playlist dialog share the guest login card", async ({ page }) => {
  const song = { mid: "00130QSx4Vttvz", id: 97, name: "游客验收歌曲" }
  await mountQqProxy(page, (method) => method === "DoSearchForQQMusicLite" ? searchData(song) : undefined)
  const main = page.locator("#main-content")
  const login = page.getByRole("dialog", { name: "登录 QQ 音乐", exact: true })

  for (const path of ["/qq/account", "/qq/playlist?id=51&owned=1"]) {
    await page.goto(path)
    const prompt = main.locator("[data-login-required]")
    await expect(prompt).toHaveAttribute("data-slot", "card")
    await expect(prompt.getByText("登录后即可查看", { exact: true })).toBeVisible()
    await prompt.getByRole("button", { name: "登录", exact: true }).click()
    await expect(login).toBeVisible()
  }

  await page.goto("/qq/search/songs?keyword=游客验收歌曲")
  await main.getByRole("button", { name: "游客验收歌曲 的操作" }).click()
  await page.getByRole("menuitem", { name: "添加到歌单", exact: true }).click()
  const picker = page.getByRole("dialog", { name: "添加到歌单", exact: true })
  const prompt = picker.locator("[data-login-required]")
  await expect(prompt).toHaveAttribute("data-slot", "card")
  await expect(prompt.getByText("登录后即可添加到歌单", { exact: true })).toBeVisible()
  await prompt.getByRole("button", { name: "登录", exact: true }).click()
  await expect(picker).toHaveCount(0)
  await expect(login).toBeVisible()
})

test("QQ category and artist views survive refresh and browser back", async ({ page }) => {
  await mountQqProxy(page, (method) => ({
    get_hot_category: { category: [{ group_id: 1, group_name: "曲风", items: [{ item_id: 64, item_name: "轻音乐" }] }] },
    get_category_content: { retcode: 0, content: { total_cnt: 1, v_item: [{ basic: { tid: 201, title: "轻音乐合集" } }] } },
    GetSingerDetail: { singer_list: [{ basic_info: { singer_mid: "0025NhlN2yWrP4", name: "测试歌手" } }] },
    GetAlbumList: { albumList: [{ mid: "003w5X133vYBWj", name: "测试专辑" }] },
  })[method])

  await page.goto("/qq/playlists")
  await page.getByRole("combobox", { name: "歌单分类" }).click()
  await page.getByRole("option", { name: "轻音乐" }).click()
  await expect(page).toHaveURL("/qq/playlists?category=64")
  await expect(page.getByRole("link", { name: "轻音乐合集" })).toBeVisible()

  await page.goto("/qq/artist?id=0025NhlN2yWrP4")
  await page.getByRole("navigation", { name: "歌手内容" }).getByRole("link", { name: "专辑", exact: true }).click()
  await expect(page.getByRole("link", { name: "测试专辑", exact: true })).toBeVisible()
  await expect(page).toHaveURL("/qq/artist?id=0025NhlN2yWrP4&tab=albums")
  await page.reload()
  await expect(page.getByRole("link", { name: "测试专辑", exact: true })).toBeVisible()
})

test("QQ personal FM uses the shared player card and plays the next batch", async ({ page }) => {
  const tracks = [
    { mid: "00130QSx4Vttvz", name: "第一批 FM 歌曲" },
    { mid: "0039MnYb0qxYhV", name: "第二批 FM 歌曲" },
  ]
  const audio = "https://media.qq.test/personal-fm.wav"
  const requested: number[] = []
  await page.route(audio, (route) => route.fulfill({
    contentType: "audio/wav", headers: { "Access-Control-Allow-Origin": "*" }, body: createToneWav(),
  }))
  await seedQqAccount(page)
  await mountQqProxy(page, (method, params) => {
    if (method === "GetRadarSong") {
      const page = Number(params.Page)
      requested.push(page)
      return { VecSongs: [{ Track: tracks[page - 1] }], HasMore: page === 1 }
    }
    if (method === "UrlGetVkey") return playbackData(String((Array.isArray(params.songmid) ? params.songmid : [])[0]), audio)
  })
  await page.goto("/qq/fm")
  const main = page.locator("#main-content")
  await main.getByRole("button", { name: "开始收听" }).click()
  await expect(main.getByRole("heading", { name: tracks[0].name })).toBeVisible()
  await main.getByRole("button", { name: "下一首" }).click()
  await expect(main.getByRole("heading", { name: tracks[1].name })).toBeVisible()
  expect(requested).toEqual([1, 2])
  await main.getByRole("button", { name: "返回普通播放" }).click()
  await expect(main.getByRole("button", { name: "开始收听" })).toBeVisible()
})

test("QQ album and MV detail render the shared resource controls", async ({ page }) => {
  const album = "003w5X133vYBWj"
  const video = "testmv001"
  const media = "https://media.qq.test/shared-mv.mp4"
  await page.route(media, (route) => route.fulfill({ status: 200, contentType: "video/mp4", body: "" }))
  await mountQqProxy(page, (method) => {
    if (method === "get_video_info_batch") {
      return { [video]: { vid: video, name: "企鹅 MV 详情", desc: "视频简介", playcnt: 16 } }
    }
    if (method === "GetMvUrls") {
      return { [video]: { mp4: [{ code: 0, filetype: 1, url: [media] }] } }
    }
  })
  await page.route("**/api/qq-proxy/**/fcg_v8_album_info_cp.fcg", (route) => route.fulfill({
    headers: { [qqProxyHeaders.status]: "200" },
    json: { code: 0, data: {
      mid: album, name: "企鹅专辑详情", singername: "测试歌手",
      list: [{ mid: "00130QSx4Vttvz", name: "专辑验收歌曲" }],
    } },
  }))
  await page.goto(`/qq/album?id=${album}`)
  const content = page.locator("#main-content")
  await expect(content.getByRole("heading", { name: "企鹅专辑详情" })).toBeVisible()
  await expect(content.getByRole("button", { name: "加入播放队列" })).toBeVisible()
  await expect(content.getByRole("searchbox", { name: "筛选当前列表" })).toBeVisible()
  await page.goto(`/qq/mv?id=${video}`)
  await expect(content.getByRole("heading", { name: "企鹅 MV 详情" })).toBeVisible()
  await expect(content.getByText("16 次播放")).toBeVisible()
  await expect(content.locator("video source")).toHaveAttribute("src", media)
  await expect(content.getByRole("button", { name: "更多操作" })).toBeVisible()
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
  const cover = "https://media.qq.test/playlist-cover.png"
  const audio = "https://media.qq.test/playlist-cover-tone.wav"
  const songs = [
    { mid: "00130QSx4Vttvz", id: 97, name: "收藏歌单测试歌曲", cover, singer: [{ name: "测试歌手" }], interval: 180, file: { size_flac: 3000 } },
    { mid: "0039MnYb0qxYhV", id: 98, name: "第二首歌", interval: 240 },
  ]
  const ownedOffsets: number[] = []
  await page.route(cover, (route) => route.fulfill({ contentType: "image/png", body: qqPng }))
  await page.route(audio, (route) => route.fulfill({
    contentType: "audio/wav", headers: { "Access-Control-Allow-Origin": "*" }, body: createToneWav(),
  }))
  await seedQqAccount(page)
  await mountQqProxy(page, (method, param) => {
    switch (method) {
      case "GetPlaylistByUin": return { v_playlist: [
        { tid: 51, dirid: 13, dirType: 0, title: "自建验收歌单" },
        { tid: 52, dirId: 201, dirType: 0, title: "我喜欢" },
      ] }
      case "CgiGetPlaylistFavInfo": return { v_list: [{ tid: 53, dirid: 14, title: "收藏验收歌单" }] }
      case "CgiGetDiss": {
        const offset = Number(param.song_begin)
        if (Number(param.disstid) === 51) ownedOffsets.push(offset)
        return {
          dirinfo: { title: "自建验收歌单", dir_show: 2, picurl: cover },
          songlist: songs.slice(offset, offset + 1), total_song_num: 2,
        }
      }
      case "IsPlaylistFan": return { m_fan: { 53: true } }
      case "IsSongFanByMid": return { m_fan: { [songs[0].mid]: false } }
      case "UrlGetVkey": return playbackData(songs[0].mid, audio)
    }
  })
  await page.route("**/api/qq-proxy/**/fcg_ucc_getcdinfo_byids_cp.fcg", (route) => route.fulfill({
    headers: { [qqProxyHeaders.status]: "200" },
    json: { code: 0, cdlist: [{
      dissid: 53, dissname: "收藏验收歌单", logo: cover, nick: "歌单创建者", desc: "第一行<br/>第二行", tags: [{ name: "流行" }],
      songlist: songs, total_song_num: 2,
    }] },
  }))
  await page.route("**/api/qq-proxy/**/fcg_global_comment_h5.fcg", async (route) => {
    const encoded = route.request().headers()[qqProxyHeaders.query]
    const query = new URLSearchParams(String(decodeQqHeader(encoded)))
    expect(query.get("biztype")).toBe("3")
    expect(query.get("topid")).toBe("53")
    await route.fulfill({
      headers: { [qqProxyHeaders.status]: "200" },
      json: {
        code: 0, morecomment: 0,
        hot_comment: { commentlist: [{ rootcommentid: "2", nick: "热门用户", rootcommentcontent: "热门评论样例", praisenum: 3 }] },
        comment: { commenttotal: 2, commentlist: [{ rootcommentid: "1", nick: "评论用户", rootcommentcontent: "歌单评论样例", time: 1730000000 }] },
      },
    })
  })
  await page.goto("/qq/history")
  const navigation = page.getByRole("navigation", { name: "QQ 音乐导航" })
  const created = navigation.getByRole("group", { name: "创建的歌单" })
  const favorites = navigation.getByRole("group", { name: "收藏的歌单" })
  const owned = created.getByRole("link", { name: "自建验收歌单" })
  const saved = favorites.getByRole("link", { name: "收藏验收歌单" })
  await expect(owned).toBeVisible()
  await expect(saved).toHaveAttribute("href", "/qq/playlist?id=53")
  await expect(navigation.getByRole("link", { name: "我喜欢的音乐", exact: true })).toHaveCount(1)
  await owned.click()
  await expect(page).toHaveURL(/\/qq\/playlist\?id=51&owned=1&title=/)
  await expect(owned).toHaveAttribute("aria-current", "page")
  await expect(page.getByRole("heading", { name: "自建验收歌单" })).toBeVisible()
  await expect(page.getByRole("button", { name: "管理歌单" })).toBeVisible()
  await expect(page.getByRole("navigation", { name: "详情内容" })).toHaveCount(0)
  await expect(page.getByRole("button", { name: "播放 第二首歌" })).toHaveCount(0)
  await page.getByRole("button", { name: "加入播放队列" }).click()
  await expect(page.getByRole("button", { name: "播放 第二首歌" })).toBeVisible()
  expect(ownedOffsets[0]).toBe(0)
  expect(ownedOffsets.filter((offset) => offset > 0)).toEqual([1])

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
  const main = page.locator("#main-content")
  const header = main.locator('[data-slot="card"]').filter({ has: page.getByRole("heading", { name: "收藏验收歌单" }) })
  await expect(header.getByText("歌单创建者")).toBeVisible()
  await expect(header.getByText("2 首", { exact: true })).toBeVisible()
  await expect(header.getByText("流行", { exact: true })).toBeVisible()
  await expect(header.locator(`img[src="${cover}"]`)).toBeVisible()
  await expect(header.getByRole("region", { name: "收藏验收歌单简介" }).locator("p")).toHaveJSProperty("textContent", "第一行\n第二行")
  await expect(header.getByRole("button", { name: "播放全部" })).toBeEnabled()
  await header.getByRole("button", { name: "加入播放队列" }).click()
  await expect(header.getByRole("button", { name: "取消收藏" })).toHaveAttribute("aria-pressed", "true")
  await expect(header.getByRole("button", { name: "更多操作" })).toBeVisible()
  const songList = main.getByRole("list", { name: "歌曲" })
  await expect(songList.getByText("测试歌手")).toBeVisible()
  await expect(songList.getByText("无损 · FLAC", { exact: true })).toBeVisible()
  await main.getByRole("searchbox", { name: "筛选当前列表" }).fill("测试歌手")
  await expect(songList.getByRole("listitem")).toHaveCount(1)
  const song = songList.getByRole("button", { name: "播放 收藏歌单测试歌曲", exact: true })
  await song.locator(`img[src="${cover}"]`).click()
  await expect(song).toHaveAttribute("aria-current", "true")
  await expect(page.getByRole("contentinfo", { name: "播放器" }).getByRole("button", { name: "暂停", exact: true })).toBeVisible()
  await main.getByRole("button", { name: "批量操作" }).click()
  const batch = page.getByRole("dialog", { name: "批量操作" })
  await batch.getByRole("button", { name: "全选", exact: true }).click()
  await batch.getByRole("button", { name: "添加到歌单" }).click()
  await expect(page.getByRole("dialog", { name: "添加到歌单" }).getByRole("button", { name: "添加到「自建验收歌单」" })).toBeVisible()
  await page.keyboard.press("Escape")
  await page.keyboard.press("Escape")
  await main.getByRole("navigation", { name: "详情内容" }).getByRole("link", { name: "评论" }).click()
  const comments = main.getByRole("region", { name: "歌单评论" })
  await expect(comments).toHaveAttribute("data-slot", "card")
  await expect(comments.getByRole("heading", { name: "评论 2" })).toBeVisible()
  const hotComment = comments.getByRole("listitem").filter({ hasText: "热门评论样例" })
  await expect(hotComment).toHaveAttribute("data-slot", "item")
  await expect(hotComment.getByLabel("3 赞")).toBeVisible()
  await expect(comments.getByText("歌单评论样例")).toBeVisible()
  await comments.getByRole("button", { name: "最热" }).click()
  await expect(comments.getByText("歌单评论样例")).toHaveCount(0)
  await comments.getByRole("button", { name: "最新" }).click()
  await comments.getByRole("button", { name: "评论过滤" }).click()
  const commentFilter = page.getByRole("dialog", { name: "评论过滤" })
  await commentFilter.getByRole("textbox", { name: "评论排除规则" }).fill("歌单评论样例")
  await commentFilter.getByRole("button", { name: "保存评论规则" }).click()
  await expect(comments.getByText("最新评论已被过滤")).toBeVisible()
  await expect(hotComment).toBeVisible()
  await main.getByRole("navigation", { name: "详情内容" }).getByRole("link", { name: "歌曲" }).click()
  await expect(songList.getByRole("listitem")).toHaveCount(1)
})

test("QQ favorites, temporary playlist edits, and audio quality use the account's current state", async ({ page }) => {
  const cover = "https://media.qq.test/song-cover.png"
  const song = { mid: "00130QSx4Vttvz", id: 97, name: "验收歌曲", cover }
  const audio = "https://media.qq.test/qq-account-tone.wav"
  const playlist = { tid: 51, dirid: 13, dirType: 0, title: "" }
  let liked = false
  let inPlaylist = false
  const qualityRequests: string[] = []
  await page.route(cover, (route) => route.fulfill({ contentType: "image/png", body: qqPng }))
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
  await library.getByRole("button", { name: "新建歌单" }).click()
  await page.getByRole("textbox", { name: "歌单名称" }).fill("临时验收歌单")
  await page.getByRole("button", { name: "保存" }).click()
  await expect(library.getByRole("link", { name: "临时验收歌单", exact: true })).toBeVisible()
  await expect(created.getByRole("link", { name: "临时验收歌单", exact: true })).toBeVisible()
  await library.getByRole("link", { name: "临时验收歌单", exact: true }).click()
  await page.getByRole("button", { name: "管理歌单" }).click()
  await page.getByRole("menuitem", { name: "编辑歌单" }).click()
  await page.getByRole("textbox", { name: "歌单名称" }).fill("临时歌单已改名")
  await page.getByRole("button", { name: "保存" }).click()
  await expect(created.getByRole("link", { name: "临时歌单已改名", exact: true })).toBeVisible()

  await page.goto("/qq/search/songs?keyword=验收歌曲")
  const actions = page.getByRole("button", { name: "验收歌曲 的操作" })
  await actions.click()
  await page.getByRole("menuitem", { name: "喜欢歌曲" }).click()
  await expect.poll(() => liked).toBe(true)
  await actions.click()
  await page.getByRole("menuitem", { name: "添加到歌单" }).click()
  await page.getByRole("dialog", { name: "添加到歌单" }).getByRole("button", { name: "添加到「临时歌单已改名」" }).click()
  await expect.poll(() => inPlaylist).toBe(true)

  await page.getByRole("button", { name: "播放 验收歌曲", exact: true }).locator(`img[src="${cover}"]`).click()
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
  const footer = page.getByLabel("账号与设置")
  await footer.getByRole("button", { name: "账号菜单" }).click()
  await expect(page.getByRole("menu").getByRole("menuitem")).toHaveText(["退出登录"])
  await page.keyboard.press("Escape")
  await footer.getByRole("link", { name: "设置", exact: true }).click()
  await page.getByRole("link", { name: "管理企鹅账号", exact: true }).click()
  await expect(page).toHaveURL("/qq/account")
  await expect(page.getByText("绿钻会员", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "续期登录凭证" }).click()
  await expect(page.getByText("此登录方式未提供续期凭证，原会话未更改", { exact: true })).toBeVisible()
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
  await page.getByRole("menuitem", { name: "取消喜欢" }).click()
  await expect.poll(() => liked).toBe(false)
  await expect(page.getByText("暂无内容", { exact: true })).toBeVisible()
  await page.goto("/qq/library")
  await library.getByRole("link", { name: "临时歌单已改名", exact: true }).click()
  await page.getByRole("button", { name: "验收歌曲 的操作" }).click()
  await page.getByRole("menuitem", { name: "从当前列表移除" }).click()
  await page.getByRole("alertdialog").getByRole("button", { name: "移除 1 首歌曲" }).click()
  await expect.poll(() => inPlaylist).toBe(false)
  await page.getByRole("button", { name: "管理歌单" }).click()
  await page.getByRole("menuitem", { name: "删除歌单" }).click()
  await page.getByRole("alertdialog").getByRole("button", { name: "取消", exact: true }).click()
  await expect(page.getByRole("heading", { name: "临时歌单已改名" })).toBeVisible()
  await page.getByRole("button", { name: "管理歌单" }).click()
  await page.getByRole("menuitem", { name: "删除歌单" }).click()
  await page.getByRole("alertdialog").getByRole("button", { name: "删除", exact: true }).click()
  await expect(page).toHaveURL("/qq/library")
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
  await expect(page.getByRole("link", { name: "私人漫游", exact: true })).toBeVisible()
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
  const more = page.getByRole("link", { name: "浏览歌单广场", exact: true }).first()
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
