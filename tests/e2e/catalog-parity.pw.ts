import { expect, test } from "@playwright/test"
import { createToneWav } from "./audio-fixture"
import { mountNeteaseFixture } from "./netease-fixture"

test("catalog parity displays hot search details and handles explicit clipboard search", async ({ page }) => {
  await mountNeteaseFixture(page, ({ path }) => path === "/xeapi/hotsearchlist/get"
    ? { code: 200, data: [{ searchWord: "热搜示例", score: 136683, content: "新碟首发", iconType: 1, iconUrl: "hot" }] }
    : { code: 200 })
  await page.addInitScript(() => {
    let reads = 0
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { readText: () => ++reads === 1 ? Promise.reject(new DOMException("Denied", "NotAllowedError")) : Promise.resolve("  从剪贴板搜索  ") },
    })
  })
  await page.goto("/", { waitUntil: "domcontentloaded" })
  const search = page.getByRole("combobox", { name: "搜索音乐" })
  await search.click()
  const hot = page.getByRole("option", { name: /热搜示例/ })
  await expect(hot).toContainText("新碟首发")
  await expect(hot).toContainText("136683")
  await expect(hot).toContainText("HOT")
  await search.click({ button: "right" })
  await page.getByRole("menuitem", { name: "粘贴并搜索" }).click()
  await expect(page.getByText("无法读取剪贴板")).toBeVisible()
  await expect(page).toHaveURL((url) => url.pathname === "/")
  await expect(page.locator('[data-slot="dropdown-menu-content"]')).toHaveCount(0)
  await page.getByRole("button", { name: "搜索框操作" }).click()
  await page.getByRole("menuitem", { name: "粘贴并搜索" }).click()
  await expect(page).toHaveURL((url) => url.pathname === "/search/songs" && url.searchParams.get("keyword") === "从剪贴板搜索")
})

test("catalog parity groups playlist categories and retains boutique pagination cursor", async ({ page }) => {
  const cursor = 1701681000000
  const categories: string[] = []
  const cursors: number[] = []
  await mountNeteaseFixture(page, ({ path, data }) => {
    switch (path) {
      case "/xeapi/playlist/catalogue":
        return { code: 200, categories: { 0: "语种", 1: "风格" }, sub: [{ name: "华语", category: 0, hot: true }, { name: "轻音乐", category: 1, hot: false }] }
      case "/xeapi/playlist/list":
        categories.push(data.cat)
        return { code: 200, playlists: [{ id: 511, name: `${data.cat}推荐样例`, playCount: 26000 }] }
      case "/xeapi/playlist/highquality/tags":
        return { code: 200, tags: [{ name: "轻音乐" }] }
      case "/xeapi/playlist/highquality/list":
        cursors.push(Number(data.lasttime))
        return Number(data.lasttime) === 0
          ? { code: 200, more: true, playlists: [{ id: 512, name: "第一页", updateTime: cursor }] }
          : { code: 200, more: false, playlists: [{ id: 513, name: "第二页" }] }
      default:
        return { code: 200 }
    }
  })
  await page.goto("/discover?tag=first&tag=second", { waitUntil: "domcontentloaded" })
  await expect(page).toHaveURL((url) => url.pathname === "/discover/playlists" && url.searchParams.getAll("tag").join(",") === "first,second")
  const filter = page.getByRole("combobox", { name: "歌单分类" })
  await filter.click()
  await expect(page.getByRole("group", { name: "语种" })).toContainText("华语")
  await expect(page.getByRole("group", { name: "风格" })).toContainText("轻音乐")
  const chinese = page.getByRole("option", { name: /华语/ })
  await expect(chinese.getByLabel("热门分类")).toBeVisible()
  await chinese.click()
  await expect(page.getByRole("link", { name: "华语推荐样例", exact: true })).toBeVisible()
  await expect(page).toHaveURL((url) => url.searchParams.get("cat") === "华语" && url.searchParams.getAll("tag").length === 2)
  expect(categories).toEqual(["全部", "华语"])

  await page.getByRole("button", { name: "精品歌单" }).click()
  await page.getByRole("button", { name: "加载更多" }).click()
  await expect(page.getByRole("link", { name: "第二页", exact: true })).toBeVisible()
  await expect(page.getByRole("link", { name: "第一页", exact: true })).toBeVisible()
  expect(cursors).toEqual([0, cursor])
})

test("catalog parity uses detail links, keeps resource metadata and moves actions to details", async ({ page }) => {
  const media = "data:audio/wav;base64," + createToneWav().toString("base64")
  let playlistRequests = 0
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: (text: string) => Promise.resolve(sessionStorage.setItem("test-clipboard", text)) },
    })
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      if (this instanceof HTMLVideoElement) this.dataset.playAttempt = "true"
      return play.call(this)
    }
  })
  await mountNeteaseFixture(page, ({ path, data }) => {
    switch (path) {
      case "/xeapi/playlist/list":
        return { code: 200, playlists: [{ id: 630, name: "歌单卡片", trackCount: 1, playCount: 23456 }] }
      case "/xeapi/toplist/detail":
        return { code: 200, list: [{ id: 630, name: "官方榜卡片", ToplistType: "S", tracks: [{ first: "榜单歌曲", second: "作曲者" }] }] }
      case "/xeapi/v6/playlist/detail":
        if (data.id !== "630") return { code: 200 }
        playlistRequests += 1
        return { code: 200, playlist: { id: 630, name: "歌单卡片", trackCount: 1, tracks: [{ id: 42, name: "歌单测试曲", dt: 9000 }] } }
      case "/xeapi/album/new":
        return { code: 200, albums: [{ id: 631, name: "专辑卡片", size: 7, publishTime: Date.UTC(2025, 0, 2), artists: [{ name: "作曲者" }] }] }
      case "/xeapi/v1/album/631":
        return { code: 200, album: { id: 631, name: "专辑卡片" }, songs: [{ id: 43, name: "专辑测试曲", dt: 9000 }] }
      case "/xeapi/djradio/toplist":
        return { code: 200, toplist: [{ id: 632, name: "播客卡片", programCount: 3 }] }
      case "/xeapi/djradio/v2/get":
        return { code: 200, data: { id: 632, name: "播客卡片", programCount: 3 } }
      case "/xeapi/dj/program/byradio":
        return { code: 200, programs: [{ id: 44, name: "播客测试集", mainTrackId: 144 }] }
      case "/xeapi/cloudsearch/pc":
        return { code: 200, result: { mvCount: 1, mvs: [{ id: 633, name: "MV 卡片", playTime: 90000 }] } }
      case "/xeapi/v1/mv/detail":
        return { code: 200, data: { name: "MV 卡片" } }
      case "/xeapi/song/enhance/play/mv/url":
        return { code: 200, data: { url: "/fixtures/catalog-video.wav" } }
      case "/xeapi/song/enhance/player/url/v1":
        return { code: 200, data: [{ url: media }] }
      default:
        return { code: 200 }
    }
  })
  await page.route("**/fixtures/catalog-video.wav", (route) => route.fulfill({ contentType: "audio/wav", body: createToneWav() }))

  await page.goto("/discover/playlists", { waitUntil: "domcontentloaded" })
  const playlist = page.getByRole("link", { name: "歌单卡片", exact: true })
  const player = page.getByRole("contentinfo", { name: "播放器" })
  await expect(playlist).toContainText("1 首")
  await expect(playlist.locator("..").getByRole("button")).toHaveCount(0)
  await playlist.click()
  await expect(page.getByRole("heading", { name: "歌单卡片", exact: true })).toBeVisible()
  await expect(player.getByRole("button", { name: "播放", exact: true })).toBeDisabled()
  const copyActions = [["复制名称", "歌单卡片"], ["复制 ID", "630"], ["复制分享链接", "https://music.163.com/#/playlist?id=630"]]
  for (const [label, text] of copyActions) {
    await page.getByRole("button", { name: "更多操作", exact: true }).click()
    await page.getByRole("menuitem", { name: label, exact: true }).click()
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem("test-clipboard"))).toBe(text)
    await expect(page.locator('[data-slot="dropdown-menu-content"]')).toHaveCount(0)
  }
  await page.getByRole("button", { name: "播放全部", exact: true }).click()
  await expect(player.getByRole("button", { name: "暂停", exact: true })).toBeVisible()
  await expect(player.getByText("歌单测试曲", { exact: true })).toBeVisible()
  expect(playlistRequests).toBe(1)

  await page.goto("/discover/toplists")
  const chart = page.getByRole("link", { name: "官方榜卡片", exact: true })
  await expect(chart).toContainText("榜单歌曲")
  await expect(chart.locator("..").getByRole("button")).toHaveCount(0)
  await page.getByRole("link", { name: "最新音乐", exact: true }).click()
  const album = page.getByRole("link", { name: "专辑卡片", exact: true })
  await expect(album).toContainText("7 首")
  await expect(album).toContainText(/2025.01.02/)
  await expect(album).toContainText("作曲者")
  await expect(album.locator("..").getByRole("button")).toHaveCount(0)
  await album.click()
  await expect(page.getByRole("heading", { name: "专辑卡片", exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "播放全部", exact: true })).toBeEnabled()

  await page.goto("/radio-hot", { waitUntil: "domcontentloaded" })
  const radio = page.getByRole("link", { name: "播客卡片", exact: true }).first()
  await expect(radio).toContainText("3 期")
  await expect(radio.locator("..").getByRole("button")).toHaveCount(0)
  await radio.click()
  await expect(page.getByRole("heading", { name: "播客卡片", exact: true })).toBeVisible()
  await expect(page.getByRole("button", { name: "播放全部", exact: true })).toBeEnabled()
  await expect(page.getByRole("button", { name: "订阅播客", exact: true })).toBeVisible()

  await page.goto("/search/videos?keyword=验收", { waitUntil: "domcontentloaded" })
  const mv = page.getByRole("link", { name: "MV 卡片", exact: true })
  await expect(mv).toContainText("时长 1:30")
  await expect(mv.locator("..").getByRole("link")).toHaveCount(1)
  await mv.click()
  const video = page.locator("video")
  await expect.poll(() => video.evaluate((element) => (element as HTMLVideoElement).readyState)).toBeGreaterThan(0)
  await expect(video).toHaveJSProperty("paused", true)
  await expect(video).not.toHaveAttribute("data-play-attempt")
  await expect(video).toHaveJSProperty("controls", true)
})
