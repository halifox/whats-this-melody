import { expect, test, type Locator, type Page } from "@playwright/test"
import { mountNeteaseFixture } from "./netease-fixture"
import { createToneWav } from "./audio-fixture"

const entries = Array.from({ length: 12 }, (_, index) => ({
  id: index + 1,
  name: `骨架验收歌单 ${index + 1}`,
  creator: { nickname: "歌单作者" },
  trackCount: 12,
}))

const tracks = entries.map(({ id }) => ({
  id, name: `骨架验收歌曲 ${id}`, ar: [{ id: 100, name: "验收歌手" }],
  al: { id: 200, name: "验收专辑" }, dt: 90_000,
}))

function holdResponse() {
  let resolve!: (response: object) => void
  const promise = new Promise<object>((release) => { resolve = release })
  return { promise, resolve }
}

async function openOnSlowNetwork(page: Page, path: string) {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.goto(path, { waitUntil: "domcontentloaded" })
  await expect(page.locator("#main-content")).toBeVisible({ timeout: 20_000 })
  const network = await page.context().newCDPSession(page)
  await network.send("Network.enable")
  await network.send("Network.emulateNetworkConditions", {
    offline: false, latency: 400, downloadThroughput: 50_000, uploadThroughput: 20_000, connectionType: "cellular3g",
  })
}

async function boxes(...elements: Locator[]) {
  return Promise.all(elements.map(async (element) => {
    await expect(element).toBeVisible()
    const box = await element.boundingBox()
    if (!box) throw new Error("Expected a rendered layout box")
    return box
  }))
}

type LayoutBoxes = Awaited<ReturnType<typeof boxes>>

function expectSameBoxes(before: LayoutBoxes, after: LayoutBoxes,
  dimensions: (keyof LayoutBoxes[number])[] = ["x", "y", "width", "height"]) {
  for (const [index, box] of before.entries()) {
    for (const dimension of dimensions) {
      expect(Math.abs(box[dimension] - after[index][dimension]), `element ${index} ${dimension}: ${box[dimension]} → ${after[index][dimension]}`).toBeLessThanOrEqual(1)
    }
  }
}

for (const width of [390, 1440]) {
  test(`playlist discovery skeleton shares responsive cards at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    const data = holdResponse()
    await mountNeteaseFixture(page, ({ path }) => {
      if (path === "/xeapi/playlist/list") return data.promise
      if (path === "/xeapi/playlist/catalogue") return { code: 200, categories: {}, sub: [] }
      return { code: 200 }
    })

    try {
      await openOnSlowNetwork(page, "/wyy/discover/playlists")
      const main = page.locator("#main-content")
      const loading = main.locator("ul[aria-hidden=true]").first()
      const loaded = main.locator("ul").filter({ has: page.getByRole("link", { name: "骨架验收歌单 1", exact: true }) })
      const card = (grid: Locator, index: number) => grid.locator("[data-slot=card]").nth(index)
      const geometry = (grid: Locator) => boxes(
        card(grid, 0), card(grid, 0).locator("[data-slot=card-content] > *"),
        card(grid, 0).locator("[data-slot=card-title]"), card(grid, 0).locator("[data-slot=card-description]").first(),
        card(grid, 1), card(grid, width === 390 ? 2 : 5),
      )
      const before = await geometry(loading)
      data.resolve({ code: 200, playlists: entries })
      expectSameBoxes(before, await geometry(loaded))
    } finally {
      data.resolve({ code: 200, playlists: entries })
    }
  })

  test(`song search skeleton shares responsive rows at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    const data = holdResponse()
    await mountNeteaseFixture(page, ({ path }) => {
      if (path === "/xeapi/cloudsearch/pc") return data.promise
      return { code: 200 }
    })

    try {
      await openOnSlowNetwork(page, "/wyy/search/songs?keyword=骨架验收")
      const main = page.locator("#main-content")
      const loading = main.locator(width === 390 ? 'ul[aria-label=歌曲][aria-hidden=true] > li' : "table[aria-hidden=true] tbody > tr")
      const loaded = main.locator(width === 390 ? 'ul[aria-label=歌曲] > li' : "tbody > tr").filter({ has: page.getByRole("button", { name: /播放 骨架验收歌曲/ }) })
      const before = await boxes(loading.nth(0), loading.nth(1), loading.first().locator("[data-slot=skeleton].absolute"))
      data.resolve({ code: 200, result: { songs: tracks, songCount: tracks.length } })
      const cover = loaded.first().getByRole("button", { name: /^播放 骨架验收歌曲/ }).locator(".bg-muted.absolute")
      expectSameBoxes(before, await boxes(loaded.nth(0), loaded.nth(1), cover))
    } finally {
      data.resolve({ code: 200, result: { songs: tracks, songCount: tracks.length } })
    }
  })
}

test("comment skeleton keeps the avatar, text and action aligned", async ({ page }) => {
  const data = holdResponse()
  const comments = [1, 2, 3].map((id) => ({
    commentId: id, content: `骨架验收评论 ${id}`, timeStr: "刚刚", likedCount: 2, user: { nickname: "验收听众" },
  }))
  await mountNeteaseFixture(page, ({ path }) => path === "/xeapi/v2/resource/comments" ? data.promise : { code: 200 })
  const response = { code: 200, data: { comments, totalCount: 3, hasMore: false } }
  try {
    await openOnSlowNetwork(page, "/wyy/comment?id=200&type=3")
    const loading = page.locator("[data-slot=item-group][aria-hidden=true] [data-slot=item]")
    const loaded = page.locator("[data-slot=item]").filter({ hasText: /骨架验收评论/ })
    const geometry = (rows: Locator) => boxes(rows.nth(0), rows.nth(1), rows.first().locator("[data-slot=item-media]"), rows.first().locator("[data-slot=item-actions]"))
    const before = await geometry(loading)
    data.resolve(response)
    expectSameBoxes(before, await geometry(loaded))
  } finally {
    data.resolve(response)
  }
})

test("lyrics retain their viewport and player controls during a slow response", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 844 })
  const data = holdResponse()
  const result = { code: 200, lrc: { lyric: "[00:00.00]骨架验收歌词\n[00:10.00]第二行歌词" } }
  await mountNeteaseFixture(page, ({ path }) => {
    if (path === "/xeapi/cloudsearch/pc") return { code: 200, result: { songs: tracks, songCount: tracks.length } }
    if (path === "/xeapi/song/enhance/player/url/v1") return { code: 200, data: [{ id: 1, url: "/fixtures/skeleton-audio.wav" }] }
    if (path === "/xeapi/song/lyric/v1") return data.promise
    return { code: 200 }
  })
  await page.route("**/fixtures/skeleton-audio.wav", (route) => route.fulfill({ contentType: "audio/wav", body: createToneWav() }))
  await page.route("**/ncm-lyrics/**", (route) => route.fulfill({ status: 404 }))
  try {
    await openOnSlowNetwork(page, "/wyy/search/songs?keyword=骨架验收")
    await page.getByRole("button", { name: "播放 骨架验收歌曲 1", exact: true }).click()
    await page.getByRole("button", { name: "打开正在播放" }).click()
    const viewport = page.getByLabel("同步歌词")
    const footer = page.locator("[data-player-surface] footer")
    await expect(viewport).toHaveAttribute("aria-busy", "true")
    const before = await boxes(viewport, footer)
    data.resolve(result)
    await expect(viewport.getByRole("button", { name: "骨架验收歌词" })).toBeVisible()
    expectSameBoxes(before, await boxes(viewport, footer))
  } finally {
    data.resolve(result)
  }
})

test("playlist detail keeps its cover, footer and song navigation in place", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const data = holdResponse()
  const result = { code: 200, playlist: { ...entries[0], tracks, description: "验收歌单简介" } }
  await mountNeteaseFixture(page, ({ path }) => path === "/xeapi/v6/playlist/detail" ? data.promise : { code: 200 })
  try {
    await openOnSlowNetwork(page, "/wyy/playlist?id=1")
    const main = page.locator("#main-content")
    const header = main.locator("[data-slot=card]").first()
    const navigation = main.getByRole("navigation", { name: "详情内容" })
    const cover = header.locator("[data-slot=card-content] .shrink-0").first()
    const footer = header.locator("[data-slot=card-footer]")
    const before = await boxes(cover, footer, navigation)
    data.resolve(result)
    await expect(main.getByRole("heading", { name: entries[0].name })).toBeVisible()
    await expect(main.getByRole("button", { name: "播放 骨架验收歌曲 1", exact: true })).toBeVisible()
    expectSameBoxes(before, await boxes(cover, footer, navigation))
  } finally {
    data.resolve(result)
  }
})

test("video retains the same frame for metadata, stream loading and the video", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const details = holdResponse()
  const stream = holdResponse()
  const detailData = { code: 200, data: { title: "骨架验收视频", playCount: 12, resolutions: [{ resolution: 720 }] } }
  const streamData = { code: 200, urls: [{ url: "/fixtures/skeleton-video.mp4" }] }
  await mountNeteaseFixture(page, ({ path }) => {
    if (path === "/xeapi/cloudvideo/v1/video/detail") return details.promise
    if (path === "/xeapi/cloudvideo/playurl") return stream.promise
    return { code: 200 }
  })
  await page.route("**/fixtures/skeleton-video.mp4", (route) => route.fulfill({ status: 404 }))
  try {
    await openOnSlowNetwork(page, "/wyy/video?id=fixtureVideo&type=video&autoplay=0")
    const placeholder = page.getByRole("status", { name: "正在加载视频" })
    const before = await boxes(placeholder)
    details.resolve(detailData)
    await expect(page.getByRole("heading", { name: "骨架验收视频" })).toBeVisible()
    expectSameBoxes(before, await boxes(placeholder))
    stream.resolve(streamData)
    expectSameBoxes(before, await boxes(page.locator("video[aria-label=骨架验收视频]")))
  } finally {
    details.resolve(detailData)
    stream.resolve(streamData)
  }
})

test("QR code fills its placeholder without moving the status", async ({ page }) => {
  const data = holdResponse()
  const key = { code: 200, unikey: "skeleton-fixture-qr" }
  await mountNeteaseFixture(page, ({ path }) => {
    if (path === "/xeapi/login/qrcode/unikey") return data.promise
    if (path === "/xeapi/login/qrcode/client/login") return { code: 801 }
    return { code: 200 }
  })
  try {
    await openOnSlowNetwork(page, "/wyy/discover/playlists")
    await page.getByRole("button", { name: "登录", exact: true }).click()
    const dialog = page.getByRole("dialog", { name: "登录网易云音乐" })
    const status = dialog.getByRole("status")
    const placeholder = dialog.locator("[data-slot=skeleton]")
    await expect.poll(async () => Math.round((await placeholder.boundingBox())?.width ?? 0)).toBe(176)
    const before = await boxes(placeholder, status)
    data.resolve(key)
    expectSameBoxes(before, await boxes(dialog.locator("svg").filter({ has: page.locator("title", { hasText: "网易云音乐登录二维码" }) }), status))
  } finally {
    data.resolve(key)
  }
})

test("streaming artist view reserves its selector, group header and tracks", async ({ page }) => {
  const baseUrl = "https://skeleton-streaming-fixture.test"
  await page.setViewportSize({ width: 1440, height: 844 })
  await page.addInitScript((url) => {
    localStorage.setItem("music-web.streaming.v1", JSON.stringify({
      enabled: true, activeServerId: "fixture",
      servers: [{ id: "fixture", name: "流媒体验收", type: "navidrome", url, username: "listener", password: "fixture-password" }],
    }))
  }, baseUrl)
  await mountNeteaseFixture(page)
  const data = holdResponse()
  const songs = tracks.map(({ id, name }) => ({ id: String(id), title: name, artist: "流媒体验收歌手", artistId: "artist", album: "流媒体验收专辑" }))
  const response = { "subsonic-response": { status: "ok", searchResult3: { song: songs } } }
  await page.route(`${baseUrl}/rest/search3?*`, async (route) => {
    await route.fulfill({ json: await data.promise, headers: { "access-control-allow-origin": "*" } })
  })
  try {
    await openOnSlowNetwork(page, "/wyy/streaming/artists")
    const main = page.locator("#main-content")
    const selector = main.getByRole("combobox", { name: "选择歌手" })
    const heading = main.locator("[data-slot=card]").filter({ has: page.locator("[data-slot=table]") }).locator("[data-slot=card-title] h2")
    const table = main.locator('[data-slot=table][aria-label=歌曲]')
    const geometry = () => boxes(selector, table.locator("tbody tr").nth(0), table.locator("tbody tr").nth(1))
    const before = await geometry()
    const titleBefore = await boxes(heading)
    data.resolve(response)
    await expect(heading).toHaveText("流媒体验收歌手")
    expectSameBoxes(titleBefore, await boxes(heading), ["x", "y", "height"])
    expectSameBoxes(before, await geometry())
  } finally {
    data.resolve(response)
  }
})
