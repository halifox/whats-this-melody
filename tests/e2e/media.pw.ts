import { expect, test, type Page } from "@playwright/test"
import { createToneWav } from "./audio-fixture"
import { mountNeteaseFixture, neteaseRelayPath, type NeteaseFixtureRequest } from "./netease-fixture"

const fmAudio = "data:audio/wav;base64," + createToneWav().toString("base64")

async function mountMediaFixtures(page: Page, requests: NeteaseFixtureRequest[]) {
  let subscribed = false
  await mountNeteaseFixture(page, (entry) => {
    const { path, data } = entry
    requests.push(entry)
    const station = { id: 202, name: "验收播客", programCount: 2 }
    const comment = { commentId: 301, content: "第一条评论", likedCount: 3, time: 925, user: { nickname: "听众" } }
    let result: object = { code: 200 }
    switch (path) {
      case "/xeapi/w/nuser/account/get":
        result = { code: 200, profile: { userId: 1, nickname: "验收账号" } }
        break
      case "/xeapi/djradio/category/get":
        result = { categories: [{ id: 201, name: "验收分类" }] }
        break
      case "/xeapi/djradio/toplist":
        result = { toplist: [station] }
        break
      case "/xeapi/djradio/home/category/recommend":
        result = { data: [{ categoryId: 201, categoryName: "分类推荐标题", radios: [{ id: 203, name: "分类推荐播客" }] }] }
        break
      case "/xeapi/djradio/recommend":
        result = { djRadios: [{ id: 203, name: "分类推荐播客" }] }
        break
      case "/xeapi/djradio/hot":
        result = { djRadios: [station] }
        break
      case "/xeapi/djradio/v2/get":
        result = { data: station }
        break
      case "/xeapi/djradio/sub":
      case "/xeapi/djradio/unsub":
        subscribed = path === "/xeapi/djradio/sub"
        break
      case "/xeapi/djradio/get/subed":
        result = { code: 200, djRadios: subscribed ? [station] : [] }
        break
      case "/xeapi/dj/program/byradio":
        result = Number(data.offset) === 0
          ? { programs: [{ id: 401, name: "验收节目一", mainTrackId: 501 }], count: 2, more: true }
          : { programs: [{ id: 402, name: "验收节目二", mainTrackId: 502 }], count: 2, more: false }
        break
      case "/xeapi/dj/program/detail":
        result = { program: { id: 401, name: "验收节目一", mainTrackId: 501 } }
        break
      case "/xeapi/v2/resource/comments":
        result = Number(data.pageNo) === 2
          ? { data: { comments: [{ ...comment, commentId: 302, content: "第二条评论" }], hasMore: false, totalCount: 2 } }
          : { data: { comments: [comment], hasMore: true, totalCount: 2 } }
        break
      case "/xeapi/cloudvideo/v1/video/detail":
        result = { data: { title: "验收普通视频", resolutions: [{ resolution: 720 }], playCount: 12, subscribeCount: 0 } }
        break
      case "/xeapi/comment/commentthread/info":
        result = { likedCount: 6 }
        break
      case "/xeapi/cloudvideo/playurl":
        result = { urls: [{ url: "/fixtures/test-video.mp4" }] }
        break
      case "/xeapi/v6/playlist/detail":
        result = { code: 200, playlist: {
          id: 256, name: "验收听歌歌单", trackCount: 1,
          tracks: [{ id: 42, name: "验收打卡曲目", dt: 9000 }],
        } }
        break
      case "/xeapi/song/enhance/player/url/v1":
        result = { code: 200, data: [{ url: fmAudio }] }
        break
      case "/xeapi/v1/radio/get":
        result = { code: 200, data: [{ id: 604, name: "FM 第一首" }, { id: 605, name: "FM 第二首" }] }
        break
      case "/xeapi/v2/resource/comments/hug/list":
        result = { code: 200, data: { total: 7 } }
        break
    }
    return result
  })
  await page.route("**/fixtures/test-video.mp4", (route) => route.fulfill({ status: 404 }))
}

async function mockSignedInAccount(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("music.library.active", JSON.stringify({
      mode: "cookie",
      profile: { id: "1", name: "验收账号" },
      cookie: "MUSIC_U=browser-test-only;os=pc;",
      refreshedAt: Date.now(),
    }))
  })
}

for (const width of [320, 1280]) {
  test(`keeps adjacent podcast covers inside their cards at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    const artwork = "https://artwork.example.test/podcast.svg"
    await page.route(artwork, (route) => route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="1800" height="450"><rect width="100%" height="100%"/></svg>',
    }))
    await mountNeteaseFixture(page, ({ path }) => path === "/xeapi/djradio/toplist"
      ? { toplist: [{ id: 202, name: "宽幅封面播客", picUrl: artwork }, { id: 203, name: "相邻播客", picUrl: artwork }] }
      : { code: 200 })
    await page.goto("/radio-hot")

    const card = page.getByRole("link", { name: "宽幅封面播客" })
    const image = card.locator("img")
    await expect(image).toHaveJSProperty("naturalWidth", 1800)
    const cover = (await image.boundingBox())!
    const bounds = (await card.boundingBox())!
    expect(Math.abs(cover.width - cover.height)).toBeLessThan(1)
    expect(cover.x).toBeGreaterThanOrEqual(bounds.x)
    expect(cover.x + cover.width).toBeLessThanOrEqual(bounds.x + bounds.width)
    expect(cover.y).toBeGreaterThanOrEqual(bounds.y)
    expect(cover.y + cover.height).toBeLessThanOrEqual(bounds.y + bounds.height)
    const adjacent = page.getByRole("link", { name: "相邻播客" }).locator("img")
    await expect(adjacent).toHaveJSProperty("naturalWidth", 1800)
    const nextCover = (await adjacent.boundingBox())!
    expect(cover.y).toBe(nextCover.y)
    expect(cover.x + cover.width).toBeLessThan(nextCover.x)
    await expect(page.locator("#main-content")).toHaveJSProperty("scrollWidth",
      await page.locator("#main-content").evaluate((element) => element.clientWidth))
  })
}

test("navigates podcast categories, pages through episodes, and opens program comments", async ({ page }) => {
  const requests: NeteaseFixtureRequest[] = []
  await mountMediaFixtures(page, requests)
  await page.goto("/radio-hot")
  const recommendations = page.getByRole("tabpanel", { name: "推荐", exact: true })
  await expect(recommendations.getByRole("link", { name: "验收分类" })).toBeVisible({ timeout: 15_000 })
  await expect(page.getByRole("heading", { name: "热门推荐" })).toBeVisible()
  await expect(page.getByRole("link", { name: "验收播客" })).toBeVisible()
  await expect(page.getByRole("link", { name: "分类推荐播客" })).toBeVisible()
  await page.getByRole("button", { name: "分类推荐播客的更多操作" }).click()
  await expect(page.getByRole("menuitem", { name: "复制分享链接" })).toBeVisible()
  await page.keyboard.press("Escape")
  await page.getByRole("tab", { name: "分类", exact: true }).click()
  await page.getByRole("tabpanel", { name: "分类", exact: true }).getByRole("link", { name: "验收分类" }).click()
  await expect(page.getByRole("heading", { name: "验收分类" })).toBeVisible()
  await page.getByRole("tab", { name: "推荐", exact: true }).click()
  await expect(page.getByRole("link", { name: "分类推荐播客" })).toBeVisible()
  await page.getByRole("tab", { name: "热门", exact: true }).click()
  await page.getByRole("link", { name: "验收播客" }).click()
  await expect(page.getByRole("heading", { name: "验收播客" })).toBeVisible()
  await page.getByRole("button", { name: "加载更多节目" }).click()
  await expect(page.getByText("验收节目二")).toBeVisible()
  expect(requests.findLast((request) => request.path === "/xeapi/dj/program/byradio")?.data.offset).toBe("1")
  await page.getByRole("listitem").filter({ hasText: "验收节目一" }).getByRole("link", { name: "评论" }).click()
  await expect(page).toHaveURL(/\/comment\?id=401&type=4/)
  await expect(page.getByText("第一条评论")).toBeVisible()
  await page.getByRole("button", { name: "加载更多" }).click()
  await expect(page.getByText("第二条评论")).toBeVisible()
  expect(requests.findLast((request) => request.path === "/xeapi/v2/resource/comments")?.data.cursor).toBe("925")
})

test("keeps regular video IDs intact and uses hot comments by default", async ({ page }) => {
  const requests: NeteaseFixtureRequest[] = []
  await mountMediaFixtures(page, requests)
  await page.goto("/video?id=ALPHANUM123&type=video")
  await expect(page.getByRole("heading", { name: "验收普通视频" })).toBeVisible()
  await expect(page.locator("video")).toHaveAttribute("src", "/fixtures/test-video.mp4")
  await expect(page.getByText("6 赞")).toBeVisible()
  await expect(page.getByText("0 次收藏")).toBeVisible()
  await page.getByRole("button", { name: "重新加载" }).click()
  await expect(page.getByRole("button", { name: "重新加载" })).toBeVisible()
  await expect(page.getByRole("button", { name: "最热", exact: true })).toHaveAttribute("aria-pressed", "true")
  expect(requests.find((request) => request.path === "/xeapi/cloudvideo/playurl")?.data.ids).toBe('["ALPHANUM123"]')
  const comment = requests.find((request) => request.path === "/xeapi/v2/resource/comments")?.data
  expect(comment?.threadId).toBe("R_VI_62_ALPHANUM123")
  expect(comment?.sortType).toBe("2")
})

test("toggles comment likes and displays hug counts against the signed-in fixture", async ({ page }) => {
  const requests: NeteaseFixtureRequest[] = []
  await mockSignedInAccount(page)
  await mountMediaFixtures(page, requests)
  const restored = page.waitForResponse((response) => new URL(response.url()).pathname === neteaseRelayPath("/xeapi/song/like/get"))
  await page.goto("/comment?id=401&type=4")
  await restored
  await expect(page.getByRole("heading", { name: "验收节目一" })).toBeVisible()
  await page.getByRole("button", { name: "点赞 听众的评论，3 赞", exact: true }).click()
  await expect(page.getByRole("button", { name: "取消点赞 听众的评论，4 赞" })).toHaveText("4")
  await page.getByRole("button", { name: "取消点赞 听众的评论，4 赞" }).click()
  await expect(page.getByRole("button", { name: "点赞 听众的评论，3 赞", exact: true })).toHaveText("3")
  await page.getByRole("button", { name: "抱一抱 听众的评论" }).click()
  await expect(page.getByText("抱一抱成功，已有 7 人送出拥抱")).toBeVisible()
  expect(requests.filter(({ path }) => path.startsWith("/xeapi/resource/")).map(({ path, data }) => [path, data.threadId])).toEqual([
    ["/xeapi/resource/like", "A_DJ_1_301"],
    ["/xeapi/resource/unlike", "A_DJ_1_301"],
  ])
})

test("starts FM and skips a track moved to the trash", async ({ page }) => {
  const requests: NeteaseFixtureRequest[] = []
  await mockSignedInAccount(page)
  await mountMediaFixtures(page, requests)
  await page.goto("/personal-fm")
  await page.getByRole("button", { name: "开始收听" }).click()
  await expect(page.getByRole("heading", { name: "FM 第一首" })).toBeVisible()
  await page.getByRole("button", { name: "不喜欢" }).click()
  await expect(page.getByRole("heading", { name: "FM 第二首" })).toBeVisible()
  expect(requests.find((request) => request.path === "/xeapi/radio/trash/add")?.data.songId).toBe("604")
  await page.getByRole("button", { name: "返回普通播放" }).click()
  await expect(page.getByRole("button", { name: "开始收听" })).toBeVisible()
})


test("uses podcast subscription controls and queues every episode for play all", async ({ page }) => {
  const requests: NeteaseFixtureRequest[] = []
  await mockSignedInAccount(page)
  await mountMediaFixtures(page, requests)
  const restored = page.waitForResponse((response) => new URL(response.url()).pathname === neteaseRelayPath("/xeapi/song/like/get"))
  await page.goto("/radio?id=202")
  await restored
  await page.getByRole("button", { name: "订阅播客", exact: true }).click()
  await page.getByRole("button", { name: "取消订阅播客", exact: true }).click()
  await expect(page.getByRole("button", { name: "订阅播客", exact: true })).toBeVisible()
  expect(requests.filter(({ path }) => /^\/xeapi\/djradio\/(?:sub|unsub)$/.test(path)).map(({ path, data }) => [path, data.id])).toEqual([
    ["/xeapi/djradio/sub", "202"],
    ["/xeapi/djradio/unsub", "202"],
  ])

  await page.getByRole("button", { name: "播放全部" }).click()
  const player = page.locator('footer[aria-label="播放器"]')
  await expect(player.getByText("验收节目一")).toBeVisible()
  await player.getByRole("button", { name: "下一首", exact: true }).click()
  await expect(player.getByText("验收节目二")).toBeVisible()
  await expect.poll(() => requests.filter(({ path }) => path === "/xeapi/song/enhance/player/url/v1").map(({ data }) => data.ids))
    .toEqual(expect.arrayContaining(["[501]", "[502]"]))
})


test("checks in actual playback time for a signed-in playlist track", async ({ page }) => {
  await mockSignedInAccount(page)
  await page.addInitScript(() => {
    localStorage.setItem("music.preferences", JSON.stringify({
      scrobbleSong: true,
      scrobbleThresholdRatio: 100,
      scrobbleThresholdSeconds: 1,
    }))
  })
  const requests: NeteaseFixtureRequest[] = []
  await mountMediaFixtures(page, requests)
  const restored = page.waitForResponse((response) => new URL(response.url()).pathname === neteaseRelayPath("/xeapi/song/like/get"))
  await page.goto("/playlist?id=256")
  await restored
  await page.getByRole("button", { name: "播放 验收打卡曲目", exact: true }).click()
  await expect.poll(() => requests
    .filter(({ path }) => path === "/xeapi/feedback/weblog")
    .map(({ request, data }) => ({
      method: request.method(),
      cookie: Buffer.from(request.headers()["x-netease-cookie"] ?? "", "base64url").toString(),
      os: request.headers()["x-os"],
      auth: request.headers()["x-music-u"],
      logs: JSON.parse(String(data.logs)),
    }))).toEqual([
    {
      method: "POST",
      cookie: expect.stringMatching(/(?:^|; )MUSIC_U=browser-test-only(?:;|$)/),
      os: "android",
      auth: "browser-test-only",
      logs: [{ action: "startplay", json: expect.objectContaining({ id: "42", content: "id=256" }) }],
    },
    {
      method: "POST",
      cookie: expect.stringMatching(/(?:^|; )MUSIC_U=browser-test-only(?:;|$)/),
      os: "android",
      auth: "browser-test-only",
      logs: [{ action: "play", json: expect.objectContaining({ id: "42", sourceId: "256", time: "1" }) }],
    },
  ])
})

test("comment sorting exposes a named exclusive control and preserves request semantics", async ({ page }) => {
  const requests: NeteaseFixtureRequest[] = []
  await mountMediaFixtures(page, requests)
  await page.goto("/comment?id=401&type=4")
  await expect(page.getByRole("group", { name: "评论排序" })).toBeVisible()
  await expect(page.getByRole("button", { name: "最新", exact: true })).toHaveAttribute("aria-pressed", "true")
  await page.getByRole("button", { name: "推荐", exact: true }).click()
  await expect(page.getByRole("button", { name: "推荐", exact: true })).toHaveAttribute("aria-pressed", "true")
  await expect.poll(() => requests.findLast(({ path }) => path === "/xeapi/v2/resource/comments")?.data.sortType).toBe("99")
  await page.getByRole("button", { name: "最热", exact: true }).click()
  await expect.poll(() => requests.findLast(({ path }) => path === "/xeapi/v2/resource/comments")?.data.sortType).toBe("2")
  await expect(page.getByRole("tab", { name: "推荐", exact: true })).toHaveCount(0)
})

test("podcast long continuous titles and descriptions remain inside the narrow page", async ({ page }) => {
  const title = "VeryLongPodcastTitle".repeat(20)
  await page.setViewportSize({ width: 320, height: 800 })
  await mountNeteaseFixture(page, ({ path }) => {
    if (path === "/xeapi/djradio/v2/get") return { data: { id: 202, name: title, desc: "ContinuousDescription".repeat(30) } }
    if (path === "/xeapi/dj/program/byradio") return { programs: [{ id: 401, name: title, mainTrackId: 501 }], count: 1, more: false }
    return { code: 200 }
  })
  await page.goto("/radio?id=202")
  const heading = page.getByRole("heading", { name: title, exact: true })
  await expect(heading).toBeVisible()
  await expect(page.getByRole("tablist", { name: "播客内容" })).toBeVisible()
  const geometry = await heading.evaluate((element) => {
    const rect = element.getBoundingClientRect()
    return { right: rect.right, left: rect.left, client: element.clientWidth, scroll: element.scrollWidth, viewport: window.innerWidth }
  })
  expect(geometry.left).toBeGreaterThanOrEqual(0)
  expect(geometry.right).toBeLessThanOrEqual(geometry.viewport)
  expect(geometry.scroll).toBeLessThanOrEqual(geometry.client + 1)
  await expect(page.getByRole("button", { name: `播放 ${title}`, exact: true })).toBeVisible()
  const mainGeometry = await page.locator("main").evaluate((element) => ({ client: element.clientWidth, scroll: element.scrollWidth }))
  expect(mainGeometry.scroll).toBeLessThanOrEqual(mainGeometry.client + 1)
})

test("keeps the current video mounted while another resolution is pending", async ({ page }) => {
  let release: (() => void) | undefined
  const gate = new Promise<void>((resolve) => { release = resolve })
  await mountNeteaseFixture(page, async ({ path, data }) => {
    if (path === "/xeapi/cloudvideo/v1/video/detail") return { data: { title: "清晰度切换视频", resolutions: [{ resolution: 720 }, { resolution: 480 }] } }
    if (path === "/xeapi/cloudvideo/playurl") {
      if (Number(data.resolution) === 480) await gate
      return { urls: [{ url: `/fixtures/quality-${data.resolution}.mp4` }] }
    }
    if (path === "/xeapi/v2/resource/comments") return { data: { comments: [], hasMore: false } }
    return { code: 200 }
  })
  const wav = createToneWav()
  await page.route("**/fixtures/quality-*.mp4", (route) => {
    const headers = { "content-type": "audio/wav", "accept-ranges": "bytes" }
    const range = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range ?? "")
    if (!range) return route.fulfill({ body: wav, headers })
    const start = Number(range[1])
    const end = range[2] ? Math.min(wav.length - 1, Number(range[2])) : wav.length - 1
    return route.fulfill({
      status: 206, body: wav.subarray(start, end + 1),
      headers: { ...headers, "content-range": `bytes ${start}-${end}/${wav.length}` },
    })
  })
  await page.goto("/video?id=QUALITY&type=video")
  const video = page.locator("video")
  await expect(video).toHaveAttribute("src", "/fixtures/quality-720.mp4")
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.readyState)).toBeGreaterThanOrEqual(1)
  await video.evaluate((element: HTMLVideoElement) => {
    element.pause()
    element.currentTime = 2
    element.setAttribute("data-original-video", "true")
  })
  await expect(video).toHaveJSProperty("seeking", false)
  await expect(video).toHaveJSProperty("currentTime", 2)
  await page.getByRole("combobox", { name: "视频清晰度" }).click()
  await page.getByRole("option", { name: "480p" }).click()
  await expect(page.getByRole("status").filter({ hasText: "正在加载 480p" })).toBeVisible()
  await expect(video).toHaveAttribute("data-original-video", "true")
  await expect(video).toHaveAttribute("src", "/fixtures/quality-720.mp4")
  release?.()
  await expect(video).toHaveAttribute("src", "/fixtures/quality-480.mp4")
  await expect(video).toHaveJSProperty("currentTime", 2)
  await expect(video).toHaveJSProperty("paused", true)
})

test("podcast subscription tab asks guests to sign in and retains selected tab on reload", async ({ page }) => {
  const requests: NeteaseFixtureRequest[] = []
  await mountMediaFixtures(page, requests)
  await page.goto("/radio-hot")
  await page.getByRole("tab", { name: "我的订阅", exact: true }).click()
  await expect(page.getByRole("tabpanel", { name: "我的订阅" }).getByText("登录后查看订阅", { exact: true })).toBeVisible()
  await expect(page).toHaveURL(/tab=subscriptions/)
  await page.reload()
  await expect(page.getByRole("tab", { name: "我的订阅", exact: true })).toHaveAttribute("aria-selected", "true")
  expect(requests.some((request) => request.path.includes("djradio/get/subed"))).toBe(false)
})

test("refreshes podcast details and its cached first page, and shares the official URL", async ({ page, context }) => {
  const requests: NeteaseFixtureRequest[] = []
  await page.addInitScript(() => {
    localStorage.setItem("music.preferences", JSON.stringify({ shareUrlFormat: "mobile" }))
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (value: string) => { Reflect.set(window, "copiedPodcastUrl", value) } },
    })
  })
  await mountMediaFixtures(page, requests)
  await context.route("https://music.163.com/**", (route) => route.fulfill({
    contentType: "text/html; charset=utf-8",
    body: "<p>网易云播客源页面</p>",
  }))
  await page.goto("/radio?id=202")
  await page.getByRole("button", { name: "加载更多节目" }).click()
  await expect(page.getByText("验收节目二")).toBeVisible()
  await page.getByRole("searchbox", { name: "搜索节目" }).fill("无结果")
  await expect(page.getByText("没有匹配的节目")).toBeVisible()

  await page.getByRole("button", { name: "刷新", exact: true }).click()
  await page.getByRole("menuitem", { name: "刷新播客" }).click()
  await expect(page.getByRole("searchbox", { name: "搜索节目" })).toHaveValue("")
  await expect.poll(() => requests.filter(({ path }) => path === "/xeapi/djradio/v2/get").length).toBe(2)
  await expect.poll(() => requests.filter(({ path }) => path === "/xeapi/dj/program/byradio").map(({ data }) => data.offset)).toEqual(["0", "1", "0", "1"])
  await expect(page.getByText("验收节目二")).toBeVisible()

  await page.getByRole("button", { name: "刷新", exact: true }).click()
  await page.getByRole("menuitem", { name: "刷新缓存" }).click()
  await expect.poll(() => requests.filter(({ path }) => path === "/xeapi/djradio/v2/get").length).toBe(3)
  await expect(page.getByText("验收节目二")).toHaveCount(0)
  await expect(page.getByRole("button", { name: "加载更多节目" })).toBeVisible()
  expect(requests.filter(({ path }) => path === "/xeapi/dj/program/byradio").map(({ data }) => data.offset)).toEqual(["0", "1", "0", "1", "0"])

  await page.getByRole("button", { name: "更多操作", exact: true }).click()
  await page.getByRole("menuitem", { name: "复制分享链接" }).click()
  await expect(page.getByText("已复制分享链接", { exact: true })).toBeVisible()
  expect(await page.evaluate(() => Reflect.get(window, "copiedPodcastUrl"))).toBe("https://y.music.163.com/m/djradio?id=202")
  await page.getByRole("button", { name: "更多操作", exact: true }).click()
  const popupOpened = page.waitForEvent("popup")
  await page.getByRole("menuitem", { name: "在网易云音乐打开" }).click()
  const popup = await popupOpened
  await expect(popup).toHaveURL("https://music.163.com/#/djradio?id=202")
  await expect(popup.getByText("网易云播客源页面")).toBeVisible()
  await popup.close()
  await page.getByRole("tab", { name: "评论", exact: true }).click()
  await expect(page.getByText("第一条评论")).toBeVisible()
  expect(requests.findLast(({ path }) => path === "/xeapi/v2/resource/comments")?.data.threadId).toBe("A_DR_14_202")
})

test("shows podcast refresh failure and retries without discarding cached details", async ({ page }) => {
  let fail = false
  let detailRequests = 0
  await mountNeteaseFixture(page, ({ path }) => {
    if (path === "/xeapi/djradio/v2/get") {
      detailRequests += 1
      return fail ? { code: 200 } : { data: { id: 202, name: "可恢复播客" } }
    }
    return { code: 200 }
  })
  await page.goto("/radio?id=202")
  await expect(page.getByRole("heading", { name: "可恢复播客" })).toBeVisible()
  fail = true
  await page.getByRole("button", { name: "刷新", exact: true }).click()
  await page.getByRole("menuitem", { name: "刷新播客" }).click()
  await expect(page.getByText("未找到播客详情")).toBeVisible({ timeout: 15_000 })
  await expect(page.getByRole("heading", { name: "可恢复播客" })).toBeVisible()
  fail = false
  const lastFailedCount = detailRequests
  await page.getByRole("button", { name: "重试", exact: true }).click()
  await expect(page.getByText("未找到播客详情")).toHaveCount(0)
  expect(detailRequests).toBeGreaterThan(lastFailedCount)
})

test("attempts MV autoplay and leaves controls available when the browser blocks it", async ({ page }) => {
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      if (!(this instanceof HTMLVideoElement)) return play.call(this)
      this.dataset.playAttempt = "true"
      return Promise.reject(new DOMException("Autoplay is blocked", "NotAllowedError"))
    }
  })
  const requests: NeteaseFixtureRequest[] = []
  await mountNeteaseFixture(page, (entry) => {
    requests.push(entry)
    switch (entry.path) {
      case "/xeapi/v1/mv/detail":
        return { data: { name: "验收 MV", desc: "验收 MV 简介", artists: [{ id: 77, name: "验收歌手" }], brs: { 720: "720" }, subCount: 5 } }
      case "/xeapi/song/enhance/play/mv/url":
        return { data: { url: "/fixtures/test-mv.wav" } }
      case "/xeapi/comment/commentthread/info":
        return { data: { likedCount: 10 } }
      default:
        return { code: 200 }
    }
  })
  await page.route("**/fixtures/test-mv.wav", (route) => route.fulfill({ contentType: "audio/wav", body: createToneWav() }))
  await page.goto("/video?id=999")
  await expect(page.getByRole("heading", { name: "验收 MV" })).toBeVisible()
  await expect(page.getByText("5 次收藏")).toBeVisible()
  await expect(page.getByText("10 赞")).toBeVisible()
  await expect(page.getByText("验收 MV 简介")).toBeVisible()
  await expect(page.getByRole("link", { name: "验收歌手" })).toHaveAttribute("href", "/artist?id=77")
  const video = page.locator("video")
  await expect(video).toHaveAttribute("data-play-attempt", "true")
  await expect(video).toHaveJSProperty("controls", true)
  await expect(video).toHaveJSProperty("paused", true)
  await expect(page.getByRole("link", { name: "全部评论" })).toHaveAttribute("href", "/comment?id=999&type=1")
  expect(requests.find(({ path }) => path === "/xeapi/song/enhance/play/mv/url")?.data.r).toBe("720")
})

test("persists comment filtering between standalone comments and Now Playing", async ({ page }) => {
  await mountMediaFixtures(page, [])
  await page.goto("/comment?id=401&type=4")
  await expect(page.getByText("第一条评论")).toBeVisible()
  await page.getByRole("button", { name: "评论过滤" }).click()
  const editor = page.getByRole("dialog", { name: "评论过滤" })
  await editor.getByRole("textbox", { name: "评论排除规则" }).fill("/^第一条/\n/^第一条/")
  await editor.getByRole("button", { name: "保存评论规则" }).click()
  await expect(editor).toHaveCount(0)
  await expect(page.getByText("第一条评论")).toHaveCount(0)

  await page.reload()
  await expect(page.getByText("当前排序的评论已被过滤")).toBeVisible()
  await page.getByRole("button", { name: "播放", exact: true }).filter({ hasText: "播放" }).click()
  await page.getByRole("button", { name: "打开正在播放" }).click()
  const nowPlaying = page.getByRole("dialog", { name: "正在播放", exact: true })
  await nowPlaying.getByRole("button", { name: /^评论(?: \(\d+\))?$/ }).click()
  await expect(nowPlaying.getByText("当前排序的评论已被过滤")).toBeVisible()
  await nowPlaying.getByRole("button", { name: "评论过滤" }).click()
  const rules = editor.getByRole("textbox", { name: "评论排除规则" })
  await expect(rules).toHaveValue("/^第一条/")
  await rules.fill("")
  await editor.getByRole("button", { name: "保存评论规则" }).click()
  await expect(nowPlaying.getByText("第一条评论")).toBeVisible()
})
