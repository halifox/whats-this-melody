import { expect, test, type Page } from "@playwright/test"
import { createToneWav } from "./audio-fixture"

const fmAudio = "data:audio/wav;base64," + createToneWav().toString("base64")

type RecordRequest = { endpoint: string; params: URLSearchParams }

async function mountMediaFixtures(page: Page, requests: RecordRequest[]) {
  let subscribed = false
  await page.route("**/api/netease/**", async (route) => {
    const url = new URL(route.request().url())
    const endpoint = url.pathname.slice("/api/netease".length)
    const params = url.searchParams
    requests.push({ endpoint, params })
    const station = { id: 202, name: "验收播客", programCount: 2 }
    const comment = { commentId: 301, content: "第一条评论", likedCount: 3, time: 925, user: { nickname: "听众" } }
    let result: object = { code: 200 }
    switch (endpoint) {
      case "/login/status":
        result = { data: { code: 200, profile: { userId: 1, nickname: "验收账号" } } }
        break
      case "/dj/catelist":
        result = { categories: [{ id: 201, name: "验收分类" }] }
        break
      case "/dj/toplist":
        result = { toplist: [station] }
        break
      case "/dj/radio/hot":
        result = { djRadios: [station] }
        break
      case "/dj/detail":
        result = { data: station }
        break
      case "/dj/sub":
        subscribed = params.get("t") === "1"
        break
      case "/dj/sublist":
        result = { code: 200, djRadios: subscribed ? [station] : [] }
        break
      case "/dj/program":
        result = params.get("offset") === "0"
          ? { programs: [{ id: 401, name: "验收节目一", mainTrackId: 501 }], count: 2, more: true }
          : { programs: [{ id: 402, name: "验收节目二", mainTrackId: 502 }], count: 2, more: false }
        break
      case "/dj/program/detail":
        result = { program: { id: 401, name: "验收节目一", mainTrackId: 501 } }
        break
      case "/comment/new":
        result = params.get("pageNo") === "2"
          ? { data: { comments: [{ ...comment, commentId: 302, content: "第二条评论" }], hasMore: false, totalCount: 2 } }
          : { data: { comments: [comment], hasMore: true, totalCount: 2 } }
        break
      case "/video/detail":
        result = { data: { title: "验收普通视频", resolutions: [{ resolution: 720 }], playCount: 12 } }
        break
      case "/video/detail/info":
        result = { likedCount: 6 }
        break
      case "/video/url":
        result = { urls: [{ url: "/fixtures/test-video.mp4" }] }
        break
      case "/playlist/detail":
        result = { code: 200, playlist: {
          id: 256, name: "验收听歌歌单", trackCount: 1,
          tracks: [{ id: 42, name: "验收打卡曲目", dt: 9000 }],
        } }
        break
      case "/song/url/v1":
        result = { code: 200, data: [{ url: fmAudio }] }
        break
      case "/personal_fm":
        result = { code: 200, data: [{ id: 604, name: "FM 第一首" }, { id: 605, name: "FM 第二首" }] }
        break
      case "/comment/hug/list":
        result = { code: 200, data: { total: 7 } }
        break
    }
    await route.fulfill({ json: result })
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

test("navigates podcast categories, pages through episodes, and opens program comments", async ({ page }) => {
  const requests: RecordRequest[] = []
  await mountMediaFixtures(page, requests)
  await page.goto("/radio-hot")
  await page.getByRole("link", { name: "验收分类" }).click()
  await expect(page.getByRole("heading", { name: "验收分类" })).toBeVisible()
  await page.getByRole("link", { name: "验收播客" }).click()
  await expect(page.getByRole("heading", { name: "验收播客" })).toBeVisible()
  await page.getByRole("button", { name: "加载更多节目" }).click()
  await expect(page.getByText("验收节目二")).toBeVisible()
  expect(requests.findLast((request) => request.endpoint === "/dj/program")?.params.get("offset")).toBe("1")
  await page.getByRole("listitem").filter({ hasText: "验收节目一" }).getByRole("link", { name: "评论" }).click()
  await expect(page).toHaveURL(/\/comment\?id=401&type=4/)
  await expect(page.getByText("第一条评论")).toBeVisible()
  await page.getByRole("button", { name: "加载更多" }).click()
  await expect(page.getByText("第二条评论")).toBeVisible()
  expect(requests.findLast((request) => request.endpoint === "/comment/new")?.params.get("cursor")).toBe("925")
})

test("keeps regular video IDs intact and uses hot comments by default", async ({ page }) => {
  const requests: RecordRequest[] = []
  await mountMediaFixtures(page, requests)
  await page.goto("/video?id=ALPHANUM123&type=video")
  await expect(page.getByRole("heading", { name: "验收普通视频" })).toBeVisible()
  await expect(page.locator("video")).toHaveAttribute("src", "/fixtures/test-video.mp4")
  await expect(page.getByText("6 赞")).toBeVisible()
  await expect(page.getByRole("button", { name: "重新加载" })).toBeVisible()
  await expect(page.getByRole("tab", { name: "最热" })).toHaveAttribute("aria-selected", "true")
  expect(requests.find((request) => request.endpoint === "/video/url")?.params.get("id")).toBe("ALPHANUM123")
  const comment = requests.find((request) => request.endpoint === "/comment/new")?.params
  expect(comment?.get("id")).toBe("ALPHANUM123")
  expect(comment?.get("type")).toBe("5")
  expect(comment?.get("sortType")).toBe("2")
})

test("toggles comment likes and displays hug counts against the signed-in fixture", async ({ page }) => {
  const requests: RecordRequest[] = []
  await mockSignedInAccount(page)
  await mountMediaFixtures(page, requests)
  const restored = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/netease/likelist")
  await page.goto("/comment?id=401&type=4")
  await restored
  await expect(page.getByRole("heading", { name: "验收节目一" })).toBeVisible()
  await page.getByRole("button", { name: "点赞", exact: true }).click()
  await expect(page.getByRole("button", { name: "取消点赞" })).toHaveText("4")
  await page.getByRole("button", { name: "取消点赞" }).click()
  await expect(page.getByRole("button", { name: "点赞", exact: true })).toHaveText("3")
  await page.getByRole("button", { name: "抱一抱" }).click()
  await expect(page.getByText("抱一抱成功，已有 7 人送出拥抱")).toBeVisible()
  expect(requests.filter((request) => request.endpoint === "/resource/like").map((request) => request.params.get("t"))).toEqual(["1", "2"])
})

test("starts FM and skips a track moved to the trash", async ({ page }) => {
  const requests: RecordRequest[] = []
  await mockSignedInAccount(page)
  await mountMediaFixtures(page, requests)
  await page.goto("/personal-fm")
  await page.getByRole("button", { name: "开始收听" }).click()
  await expect(page.getByRole("heading", { name: "FM 第一首" })).toBeVisible()
  await page.getByRole("button", { name: "不喜欢" }).click()
  await expect(page.getByRole("heading", { name: "FM 第二首" })).toBeVisible()
  expect(requests.find((request) => request.endpoint === "/fm_trash")?.params.get("id")).toBe("604")
  await page.getByRole("button", { name: "返回普通播放" }).click()
  await expect(page.getByRole("button", { name: "开始收听" })).toBeVisible()
})


test("uses podcast subscription controls and queues every episode for play all", async ({ page }) => {
  const requests: RecordRequest[] = []
  await mockSignedInAccount(page)
  await mountMediaFixtures(page, requests)
  const restored = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/netease/likelist")
  await page.goto("/radio?id=202")
  await restored
  await page.getByRole("button", { name: "订阅播客", exact: true }).click()
  await page.getByRole("button", { name: "取消订阅播客", exact: true }).click()
  await expect(page.getByRole("button", { name: "订阅播客", exact: true })).toBeVisible()
  expect(requests.filter((request) => request.endpoint === "/dj/sub").map((request) => request.params.get("t"))).toEqual(["1", "0"])

  await page.getByRole("button", { name: "播放全部" }).click()
  const player = page.locator('footer[aria-label="播放器"]')
  await expect(player.getByText("验收节目一")).toBeVisible()
  await player.getByRole("button", { name: "下一首", exact: true }).click()
  await expect(player.getByText("验收节目二")).toBeVisible()
  expect(requests.filter(({ endpoint }) => endpoint === "/song/url/v1").map(({ params }) => params.get("id"))).toEqual(expect.arrayContaining(["501", "502"]))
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
  await mountMediaFixtures(page, [])
  const restored = page.waitForResponse((response) => new URL(response.url()).pathname === "/api/netease/likelist")
  await page.goto("/playlist?id=256")
  await restored
  const stages: { method: string; params: URLSearchParams }[] = []
  await page.route("**/api/netease/scrobble?*", async (route) => {
    const request = route.request()
    expect(new URL(request.url()).searchParams.has("cookie")).toBe(false)
    stages.push({ method: request.method(), params: new URLSearchParams(request.postData() ?? "") })
    await route.fulfill({ json: { code: 200 } })
  })
  await page.getByRole("button", { name: "播放 验收打卡曲目", exact: true }).click()
  const fields = { id: "42", sourceid: "256", cookie: "MUSIC_U=browser-test-only;os=pc;" }
  await expect.poll(() => stages.map(({ method, params }) => [method, Object.fromEntries(params)])).toEqual([
    ["POST", { ...fields, action: "startplay" }],
    ["POST", { ...fields, action: "play", time: "1" }],
  ])
})
