import { expect, test } from "@playwright/test"
import { mountNeteaseFixture } from "./netease-fixture"

for (const width of [360, 1440]) {
  test(`daily song badges follow the title at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.addInitScript(() => localStorage.setItem("music.library.active", JSON.stringify({
      mode: "cookie", profile: { id: "1", name: "推荐账号" },
      cookie: "MUSIC_U=recommendations-test-only;", refreshedAt: Date.now(),
    })))
    const song = {
      id: 900, name: "一首用来验证标题与徽章保持同行的长歌名".repeat(3),
      mv: 777, fee: 1, originCoverType: 1, dt: 185_000,
      ar: [{ name: "推荐歌手" }], al: { name: "推荐专辑" },
    }
    await mountNeteaseFixture(page, ({ path }) => {
      if (path.endsWith("/account/get")) return { code: 200, profile: { userId: 1, nickname: "推荐账号" } }
      if (path.endsWith("/recommend/songs")) return { code: 200, data: { dailySongs: [song] } }
      return { code: 200, ids: [], playlist: [], data: [] }
    })
    await page.goto("/wyy/daily-songs")

    const songs = page.getByRole(width < 768 ? "list" : "table", { name: "歌曲", exact: true })
    const title = songs.getByRole("button", { name: `播放 ${song.name}`, exact: true })
    await expect(title).toBeVisible()
    expect(await title.locator(".truncate").evaluate((text) => text.scrollWidth > text.clientWidth)).toBe(true)
    const titleBounds = (await title.boundingBox())!
    const mv = songs.getByRole("link", { name: `观看 ${song.name} 的 MV` })
    for (const badge of [songs.getByText("原唱", { exact: true }), songs.getByText("VIP", { exact: true }), mv]) {
      await expect(badge).toBeInViewport()
      const bounds = (await badge.boundingBox())!
      expect(bounds.x).toBeGreaterThanOrEqual(titleBounds.x + titleBounds.width)
      expect(bounds.y + bounds.height / 2).toBeCloseTo(titleBounds.y + titleBounds.height / 2, 0)
    }
    await expect(mv).toHaveAttribute("href", "/wyy/video?id=777&type=mv")
  })
}

test("temporary catalog sorting and fuzzy filtering preserve a row's MV and context actions", async ({ page }) => {
  const first = { id: 11, name: "Night Train (Live)", mv: 777, no: 10, fee: 1, originCoverType: 1, mark: 1048576 }
  const second = { id: 12, name: "Blue Morning", no: 2, fee: 4 }
  await mountNeteaseFixture(page, ({ path }) => path.endsWith("/playlist/detail")
    ? { code: 200, playlist: { id: 100, name: "验收歌单", tracks: [first, second] } }
    : { code: 200, data: [] })
  await page.addInitScript(() => {
    localStorage.setItem("music.song-actions", JSON.stringify({ state: { actions: { copyInfo: false }, tags: {} }, version: 0 }))
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText: async (text: string) => { sessionStorage.setItem("copied-song-value", text) } },
    })
  })
  await page.goto("/wyy/playlist?id=100")
  const table = page.getByRole("table", { name: "歌曲" })
  await expect(table.getByRole("row").nth(1)).toContainText(first.name)
  await expect(table.getByRole("link", { name: /观看 Night Train.*MV/ })).toHaveAttribute("href", "/wyy/video?id=777&type=mv")
  await expect(table.getByText("VIP")).toBeVisible()
  await expect(table.getByTitle("显式内容")).toBeVisible()

  await page.getByRole("button", { name: "排序", exact: true }).click()
  await page.getByRole("menuitemradio", { name: "曲目序号" }).click()
  await expect(table.getByRole("row").nth(1)).toContainText(second.name)

  const search = page.getByRole("searchbox", { name: "筛选当前列表" })
  await search.fill("Blu Mornng")
  await expect(table.getByRole("row")).toHaveCount(2)
  await expect(table.getByRole("row").nth(1)).toContainText(second.name)
  await search.clear()

  const rowPlay = table.getByRole("button", { name: `播放 ${first.name}` })
  await rowPlay.click({ button: "right" })
  await expect(page.getByRole("menuitem", { name: "复制歌曲信息" })).toHaveCount(0)
  await page.getByRole("menuitem", { name: "复制歌曲名称" }).click()
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("copied-song-value"))).toBe(first.name)
  await rowPlay.focus()
  await rowPlay.press("Shift+F10")
  await page.getByRole("menuitem", { name: "复制歌曲 ID" }).click()
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem("copied-song-value"))).toBe(String(first.id))
})
