import { expect, test, type Page } from "@playwright/test"
import { mountNeteaseFixture } from "./netease-fixture"
import { createToneWav, toneDuration } from "./audio-fixture"

const navidrome = "https://navidrome-fixture.test"
const jellyfin = "https://jellyfin-fixture.test"
const wav = createToneWav()
const lyric = "风从山谷吹过"
const cors = { "access-control-allow-origin": "*" }
const tracks = [
  { id: "tone", title: "山间的试听", artist: "山间乐团", artistId: "artist-tone", album: "山谷专辑", albumId: "album-tone", duration: toneDuration },
  { id: "silence", title: "静夜的试听", artist: "静夜乐团", artistId: "artist-silence", album: "夜色专辑", albumId: "album-silence", duration: toneDuration },
]
const playlist = { id: "mix-7", name: "山谷歌单", comment: "夹具歌单简介", songCount: tracks.length, entry: tracks }

async function interceptServers(page: Page) {
  await page.route(`${navidrome}/**`, async (route) => {
    const { pathname, searchParams } = new URL(route.request().url())
    if (searchParams.get("u") !== "listener" || !searchParams.get("t") || !searchParams.get("s")) {
      await route.fulfill({ status: 401, headers: cors })
      return
    }
    const responses: Record<string, object> = {
      "/rest/ping": { version: "1.16.1" },
      "/rest/search3": { searchResult3: { song: tracks } },
      "/rest/getPlaylists": { playlists: { playlist: [playlist] } },
      "/rest/getPlaylist": { playlist },
      "/rest/getLyricsBySongId": { lyricsList: { structuredLyrics: [{ synced: true, line: [{ start: 0, value: lyric }] }] } },
    }
    if (pathname === "/rest/stream" && searchParams.get("id") === "tone") {
      await route.fulfill({ headers: { ...cors, "content-type": "audio/wav" }, body: wav })
    } else if (responses[pathname]) {
      await route.fulfill({ json: { "subsonic-response": { status: "ok", ...responses[pathname] } }, headers: cors })
    } else {
      await route.fulfill({ status: 404, headers: cors })
    }
  })
  await page.route(`${jellyfin}/**`, async (route) => {
    const request = route.request()
    const { pathname } = new URL(request.url())
    if (request.method() === "OPTIONS") {
      await route.fulfill({
        status: 204,
        headers: { ...cors, "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-allow-headers": "x-emby-authorization, content-type" },
      })
    } else if (pathname === "/Users/AuthenticateByName") {
      expect(request.postDataJSON()).toEqual({ Username: "listener", Pw: "fixture-password" })
      await route.fulfill({ json: { AccessToken: "dev-token", User: { Id: "fixture-user" } }, headers: cors })
    } else if (pathname === "/System/Info/Public") {
      await route.fulfill({ json: { Version: "10.11.0" }, headers: cors })
    } else if (pathname === "/Users/fixture-user/Items") {
      expect(request.headers()["x-emby-authorization"]).toContain('Token="dev-token"')
      await route.fulfill({
        json: { Items: [{ Id: "tone", Name: "Jellyfin 试听", Type: "Audio", RunTimeTicks: toneDuration * 10_000_000 }], TotalRecordCount: 1 },
        headers: cors,
      })
    } else {
      await route.fulfill({ status: 404, headers: cors })
    }
  })
}

async function addServer(page: Page, host: string, name: string, type: "Navidrome" | "Jellyfin" = "Navidrome", select = true) {
  await page.getByRole("button", { name: "添加服务器", exact: true }).click()
  const dialog = page.getByRole("dialog", { name: "添加流媒体服务器" })
  if (type !== "Navidrome") {
    await dialog.getByRole("combobox", { name: "服务类型" }).click()
    await page.getByRole("option", { name: type, exact: true }).click()
  }
  await dialog.getByLabel("服务器名称").fill(name)
  await dialog.getByLabel("服务器地址").fill(host)
  await dialog.getByLabel("用户名").fill("listener")
  await dialog.getByLabel("密码").fill("fixture-password")
  await dialog.getByRole("button", { name: select ? "保存并连接" : "保存", exact: true }).click()
  await expect(dialog).toBeHidden()
}

test.beforeEach(async ({ page }) => {
  await interceptServers(page)
  await mountNeteaseFixture(page)
})

test("浏览 Navidrome 曲库并播放筛选后的流媒体歌单", async ({ page }) => {
  await page.goto("/streaming/songs")
  await expect(page.getByRole("heading", { name: "流媒体", exact: true })).toBeVisible()
  await addServer(page, navidrome, "Navidrome 夹具")
  await expect(page.getByRole("button", { name: `播放 ${tracks[0].title}`, exact: true })).toBeVisible()
  const streamingContent = page.locator('#main-content')
  await expect(streamingContent.locator('a[href^="/artist"], a[href^="/album"]')).toHaveCount(0)
  await expect(streamingContent.getByRole('button', { name: `${tracks[0].title} 的操作`, exact: true })).toHaveCount(0)
  await streamingContent.getByRole('button', { name: `${tracks[0].title} 的队列操作`, exact: true }).click()
  await expect(page.getByRole('menuitem')).toHaveCount(1)
  await expect(page.getByRole('menuitem', { name: '下一首播放', exact: true })).toBeVisible()
  await page.keyboard.press('Escape')

  const navigation = page.getByRole("navigation", { name: "流媒体分类" })
  await navigation.getByRole("link", { name: "歌手" }).click()
  const artistSelector = page.getByRole("combobox", { name: "选择歌手" })
  await artistSelector.click()
  await expect(artistSelector).toHaveAttribute("aria-expanded", "true")
  await page.getByRole("combobox", { name: "搜索歌手" }).fill(tracks[0].artist)
  await page.getByRole("option", { name: tracks[0].artist, exact: true }).click()
  await expect(page.getByRole("heading", { name: tracks[0].artist })).toBeVisible()
  await expect(page.getByRole("button", { name: `播放 ${tracks[1].title}`, exact: true })).toHaveCount(0)
  await artistSelector.click()
  await page.getByRole("combobox", { name: "搜索歌手" }).fill(tracks[1].artist)
  await page.getByRole("option", { name: tracks[1].artist, exact: true }).click()
  await expect(page.getByRole("heading", { name: tracks[1].artist })).toBeVisible()

  await navigation.getByRole("link", { name: "专辑" }).click()
  await page.getByRole("combobox", { name: "选择专辑" }).click()
  await page.getByRole("combobox", { name: "搜索专辑" }).fill(tracks[0].album)
  await page.getByRole("option", { name: tracks[0].album, exact: true }).click()
  await expect(page.getByRole("heading", { name: tracks[0].album })).toBeVisible()

  await navigation.getByRole("link", { name: "歌单" }).click()
  const playlistCard = page.getByRole("link", { name: playlist.name, exact: true })
  await expect(playlistCard).toContainText("2 首")
  await expect(playlistCard.locator("..").getByRole("button")).toHaveCount(0)
  await playlistCard.click()
  await expect(page).toHaveURL(/\/streaming-playlist\?id=mix-7&server=/)
  await expect(page.getByRole("heading", { name: playlist.name })).toBeVisible()
  await page.getByRole("button", { name: "更多操作", exact: true }).click()
  await expect(page.getByRole("menuitem", { name: "复制名称", exact: true })).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.getByRole("button", { name: `播放 ${tracks[1].title}`, exact: true })).toBeVisible()
  await page.getByRole("searchbox", { name: "筛选当前列表" }).fill("山间")
  await expect(page.getByRole("button", { name: `播放 ${tracks[1].title}`, exact: true })).toHaveCount(0)
  await page.getByRole("searchbox", { name: "筛选当前列表" }).fill("没有这首歌曲")
  await expect(page.getByRole("button", { name: "播放当前列表", exact: true })).toBeDisabled()
  await expect(page.getByText("没有匹配的歌曲", { exact: true })).toBeVisible()
  await page.getByRole("searchbox", { name: "筛选当前列表" }).fill("山间")
  const playback = page.waitForResponse((response) => new URL(response.url()).pathname === "/rest/stream")
  await page.getByRole("button", { name: `播放 ${tracks[0].title}`, exact: true }).click()
  expect((await playback).ok()).toBeTruthy()
  const player = page.locator('footer[aria-label="播放器"]')
  await expect(player.getByRole("button", { name: "暂停", exact: true })).toBeVisible()
  await player.getByRole("button", { name: "打开正在播放" }).click()
  await expect(page.getByRole("region", { name: "正在播放" }).getByText(lyric, { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "关闭正在播放" }).click()
  await expect(page).toHaveURL(/\/streaming-playlist\?id=mix-7&server=/)

  await page.reload()
  await expect(page.getByRole("heading", { name: playlist.name })).toBeVisible()
  await expect(page.getByRole("button", { name: `播放 ${tracks[1].title}`, exact: true })).toBeVisible()
})

test("保存两个服务商账号并在独立曲库之间切换", async ({ page }) => {
  await page.goto("/streaming/songs")
  await addServer(page, navidrome, "Navidrome 夹具")
  await expect(page.getByRole("button", { name: `播放 ${tracks[0].title}`, exact: true })).toBeVisible()
  await addServer(page, jellyfin, "Jellyfin 夹具", "Jellyfin")
  await expect(page.getByRole("button", { name: "播放 Jellyfin 试听", exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: `播放 ${tracks[0].title}`, exact: true })).toHaveCount(0)

  const switcher = page.getByRole("combobox", { name: "选择服务器" })
  await switcher.click()
  await page.getByRole("option", { name: "Navidrome 夹具" }).click()
  await expect(page.getByRole("button", { name: `播放 ${tracks[0].title}`, exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "播放 Jellyfin 试听", exact: true })).toHaveCount(0)
  await page.getByRole("button", { name: "断开连接", exact: true }).click()
  await expect(page.getByText("请选择一个服务器连接。")).toBeVisible()
  await switcher.click()
  await page.getByRole("option", { name: "Jellyfin 夹具" }).click()
  await expect(page.getByRole("button", { name: "播放 Jellyfin 试听", exact: true })).toBeVisible()
})

test("从网络设置启用流媒体并编辑、连接和移除服务器", async ({ page }) => {
  await page.goto("/settings/network")
  const streamingLink = page.getByRole("link", { name: "流媒体", exact: true })
  const streamingSwitch = page.getByRole("switch", { name: "在侧栏显示流媒体" })
  await expect(streamingLink).toHaveCount(0)
  await streamingSwitch.click()
  await expect(streamingLink).toBeVisible()

  await addServer(page, navidrome, "待修改的服务器", "Navidrome", false)
  await page.getByRole("button", { name: "编辑 待修改的服务器", exact: true }).click()
  const editor = page.getByRole("dialog", { name: "编辑服务器" })
  const url = editor.getByLabel("服务器地址")
  const savedUrl = await url.inputValue()
  await url.fill("ftp://music.example.com")
  await editor.getByRole("button", { name: "保存", exact: true }).click()
  await expect(url).toHaveAttribute("aria-invalid", "true")
  await expect(editor.getByText("请输入完整的 HTTP 或 HTTPS 服务器地址")).toBeVisible()
  await url.fill(savedUrl)
  const newName = "已修改的服务器"
  await editor.getByLabel("服务器名称").fill(newName)
  await editor.getByRole("button", { name: "保存", exact: true }).click()
  await expect(editor).toBeHidden()
  const row = page.getByRole("listitem").filter({ has: page.getByText(newName, { exact: true }) })
  await row.getByRole("button", { name: "连接", exact: true }).click()
  await expect(row.getByText("已连接", { exact: true })).toBeVisible()

  await page.reload()
  await expect(streamingSwitch).toBeChecked()
  await expect(row.getByText("已连接", { exact: true })).toBeVisible()
  await row.getByRole("button", { name: `移除 ${newName}`, exact: true }).click()
  await page.getByRole("alertdialog", { name: "移除服务器？" }).getByRole("button", { name: "移除", exact: true }).click()
  await expect(page.getByText("尚未添加服务器。")).toBeVisible()
})

test("删除正在播放的流媒体服务器后停止播放并清除旧队列", async ({ page }) => {
  const playbackUrls: string[] = []
  page.on("request", (request) => {
    if (request.url().startsWith(`${navidrome}/rest/stream?`)) playbackUrls.push(request.url())
  })
  await page.goto("/streaming/songs")
  await addServer(page, navidrome, "待删除的服务器")
  const player = page.locator('footer[aria-label="播放器"]')
  await page.getByRole("button", { name: `播放 ${tracks[0].title}`, exact: true }).click()
  await expect(player.getByRole("button", { name: "暂停", exact: true })).toBeVisible()
  expect(playbackUrls.length).toBeGreaterThan(0)

  await page.getByRole("link", { name: "设置", exact: true }).click()
  await page.getByRole("navigation", { name: "设置分类" }).getByRole("link", { name: "网络", exact: true }).click()
  await page.getByRole("button", { name: "移除 待删除的服务器", exact: true }).click()
  const countBeforeDeletion = playbackUrls.length
  await page.getByRole("alertdialog", { name: "移除服务器？" }).getByRole("button", { name: "移除", exact: true }).click()
  await expect(page.getByText("尚未添加服务器。")).toBeVisible()
  await expect(player.getByText("尚未播放", { exact: true })).toBeVisible()
  await expect(player.getByRole("button", { name: "播放", exact: true })).toBeDisabled()
  await page.reload()
  await expect(player.getByText("尚未播放", { exact: true })).toBeVisible()
  await expect(player.getByRole("button", { name: "播放", exact: true })).toBeDisabled()
  await player.getByRole("button", { name: "播放队列" }).click()
  const queue = page.getByRole("dialog", { name: "播放队列" })
  await expect(queue.getByText("队列为空", { exact: true })).toBeVisible()
  await expect(page).toHaveURL(/\/settings\/network/)
  await queue.getByRole('button', { name: '关闭播放队列' }).click()
  await expect(page.getByRole("button", { name: "添加服务器", exact: true })).toBeVisible()
  await player.getByRole("button", { name: "打开正在播放" }).click()
  await expect(page.getByRole("dialog", { name: "正在播放", exact: true }).getByText("尚未播放", { exact: true })).toBeVisible()
  await page.getByRole("button", { name: "关闭播放器" }).click()
  await expect(page).toHaveURL(/\/settings\/network/)
  expect(playbackUrls).toHaveLength(countBeforeDeletion)
})

async function seedServers(page: Page, activeServerId = "navidrome") {
  await page.addInitScript(({ navidrome, jellyfin, activeServerId }) => {
    if (localStorage.getItem("music-web.streaming.v1")) return
    localStorage.setItem("music-web.streaming.v1", JSON.stringify({
      enabled: true, activeServerId,
      servers: [
        { id: "navidrome", name: "Navidrome 夹具", type: "navidrome", url: navidrome, username: "listener", password: "fixture-password" },
        { id: "jellyfin", name: "Jellyfin 夹具", type: "jellyfin", url: jellyfin, username: "listener", password: "fixture-password", accessToken: "dev-token", userId: "fixture-user" },
      ],
    }))
  }, { navidrome, jellyfin, activeServerId })
}

test("歌单地址固定服务器作用域并兼容旧地址", async ({ page }) => {
  await seedServers(page, "jellyfin")
  let wrongServerRequests = 0
  page.on("request", (request) => {
    if (request.url().startsWith(jellyfin) && request.url().includes("mix-7")) wrongServerRequests += 1
  })
  await page.goto("/streaming-playlist?id=mix-7&server=navidrome")
  await expect(page.getByRole("heading", { name: "流媒体歌单", exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "连接 Navidrome 夹具", exact: true })).toBeVisible()
  expect(wrongServerRequests).toBe(0)
  await page.getByRole("button", { name: "连接 Navidrome 夹具", exact: true }).click()
  await expect(page.getByRole("heading", { name: playlist.name })).toBeVisible()
  await page.goto("/streaming-playlist?id=mix-7")
  await expect(page.getByRole("heading", { name: playlist.name })).toBeVisible()
  await page.goto("/streaming-playlist?id=mix-7&server=removed")
  await expect(page.getByText("此歌单的服务器已不可用。", { exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "播放全部", exact: true })).toHaveCount(0)
})

test("歌单首次失败与空态互斥，重试保留缓存歌曲", async ({ page }) => {
  await seedServers(page)
  let fail = true
  await page.route(`${navidrome}/rest/getPlaylist?*`, async (route) => {
    if (fail) await route.fulfill({ status: 503, headers: cors })
    else await route.fulfill({ json: { "subsonic-response": { status: "ok", playlist } }, headers: cors })
  })
  await page.goto("/streaming-playlist?id=mix-7&server=navidrome")
  await expect(page.getByRole("button", { name: "重试读取歌曲" })).toBeVisible({ timeout: 20000 })
  await expect(page.getByText("暂无歌曲", { exact: true })).toHaveCount(0)
  await expect(page.getByText("0 首歌曲", { exact: true })).toHaveCount(0)
  await expect(page.getByRole("button", { name: "播放全部", exact: true })).toHaveCount(0)
  fail = false
  await page.getByRole("button", { name: "重试读取歌曲" }).click()
  await expect(page.getByRole("button", { name: `播放 ${tracks[0].title}`, exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "刷新歌单", exact: true })).toHaveCount(0)
  fail = true
  await page.clock.setFixedTime(Date.now() + 120_000)
  await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")))
  await expect(page.getByRole("button", { name: "重试读取歌曲" })).toBeVisible({ timeout: 20000 })
  await expect(page.getByRole("button", { name: `播放 ${tracks[0].title}`, exact: true })).toBeVisible()
  await expect(page.getByText("暂无歌曲", { exact: true })).toHaveCount(0)
})

test("320px 长流媒体标题和曲目内容保持卡片内可达", async ({ page }) => {
  await seedServers(page)
  await page.setViewportSize({ width: 320, height: 780 })
  const name = "无空格长歌单标题".repeat(20)
  await page.route(`${navidrome}/rest/getPlaylists?*`, (route) => route.fulfill({
    json: { "subsonic-response": { status: "ok", playlists: { playlist: [{ ...playlist, name, comment: name.repeat(2) }] } } }, headers: cors,
  }))
  await page.goto("/streaming-playlist?id=mix-7&server=navidrome")
  const heading = page.getByRole("heading", { name, exact: true })
  await expect(heading).toBeVisible()
  const fits = await heading.evaluate((element) => {
    const card = element.closest('[data-slot="card"]')!
    const title = element.getBoundingClientRect()
    const bounds = card.getBoundingClientRect()
    return title.right <= bounds.right + 1 && element.scrollWidth <= element.clientWidth + 1 && card.scrollWidth <= card.clientWidth + 1
  })
  expect(fits).toBeTruthy()
  await page.getByRole("searchbox", { name: "筛选当前列表" }).fill("静夜")
  await expect(page.getByRole("button", { name: `播放 ${tracks[1].title}`, exact: true })).toBeVisible()
})
