import { expect, test, type Page } from "@playwright/test"
import { mountNeteaseFixture } from "./netease-fixture"
import { createToneWav, toneDuration } from "./audio-fixture"

const navidrome = "https://navidrome-fixture.test"
const jellyfin = "https://jellyfin-fixture.test"
const wav = createToneWav()
const lyric = "风从山谷吹过"
const cors = { "access-control-allow-origin": "*" }
const tracks = [
  { id: "tone", title: "山间的试听", artist: "山间乐团", album: "山谷专辑", duration: toneDuration },
  { id: "silence", title: "静夜的试听", artist: "静夜乐团", album: "夜色专辑", duration: toneDuration },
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
  await expect(page.getByRole("button", { name: tracks[0].title, exact: true })).toBeVisible()

  const navigation = page.getByRole("navigation", { name: "流媒体分类" })
  await navigation.getByRole("link", { name: "歌手" }).click()
  await page.getByRole("button", { name: tracks[1].artist, exact: true }).click()
  await expect(page.getByRole("heading", { name: tracks[1].artist })).toBeVisible()
  await expect(page.getByRole("button", { name: tracks[0].title, exact: true })).toHaveCount(0)

  await navigation.getByRole("link", { name: "专辑" }).click()
  await page.getByRole("button", { name: tracks[0].album, exact: true }).click()
  await expect(page.getByRole("heading", { name: tracks[0].album })).toBeVisible()

  await navigation.getByRole("link", { name: "歌单" }).click()
  await page.getByRole("link", { name: new RegExp(playlist.name) }).click()
  await expect(page).toHaveURL(/\/streaming-playlist\?id=mix-7$/)
  await expect(page.getByRole("heading", { name: playlist.name })).toBeVisible()
  await expect(page.getByRole("button", { name: tracks[1].title, exact: true })).toBeVisible()
  await page.getByRole("searchbox", { name: "搜索歌单中的歌曲" }).fill("山间")
  await expect(page.getByRole("button", { name: tracks[1].title, exact: true })).toHaveCount(0)
  const playback = page.waitForResponse((response) => new URL(response.url()).pathname === "/rest/stream")
  await page.getByRole("button", { name: `播放 ${tracks[0].title}`, exact: true }).click()
  expect((await playback).ok()).toBeTruthy()
  const player = page.locator('footer[aria-label="播放器"]')
  await expect(player.getByRole("button", { name: "暂停", exact: true })).toBeVisible()
  await player.getByRole("button", { name: "打开正在播放" }).click()
  await expect(page.getByRole("dialog").getByText(lyric, { exact: true })).toBeVisible()

  await page.reload()
  await expect(page.getByRole("heading", { name: playlist.name })).toBeVisible()
  await expect(page.getByRole("button", { name: tracks[1].title, exact: true })).toBeVisible()
})

test("保存两个服务商账号并在独立曲库之间切换", async ({ page }) => {
  await page.goto("/streaming/songs")
  await addServer(page, navidrome, "Navidrome 夹具")
  await expect(page.getByRole("button", { name: tracks[0].title, exact: true })).toBeVisible()
  await addServer(page, jellyfin, "Jellyfin 夹具", "Jellyfin")
  await expect(page.getByRole("button", { name: "Jellyfin 试听", exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: tracks[0].title, exact: true })).toHaveCount(0)

  const switcher = page.getByRole("combobox", { name: "选择服务器" })
  await switcher.click()
  await page.getByRole("option", { name: "Navidrome 夹具" }).click()
  await expect(page.getByRole("button", { name: tracks[0].title, exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "Jellyfin 试听", exact: true })).toHaveCount(0)
  await page.getByRole("button", { name: "断开连接", exact: true }).click()
  await expect(page.getByText("请选择一个服务器连接。")).toBeVisible()
  await switcher.click()
  await page.getByRole("option", { name: "Jellyfin 夹具" }).click()
  await expect(page.getByRole("button", { name: "Jellyfin 试听", exact: true })).toBeVisible()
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
  await expect(player.getByRole("button", { name: "打开正在播放" })).toBeDisabled()
  await page.reload()
  await expect(player.getByRole("button", { name: "打开正在播放" })).toBeDisabled()
  expect(playbackUrls).toHaveLength(countBeforeDeletion)
})
