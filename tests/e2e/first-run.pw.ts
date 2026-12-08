import { expect, test } from "@playwright/test"
import { mountNeteaseFixture } from "./netease-fixture"

test("opens mobile navigation on first use", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await mountNeteaseFixture(page)
  await page.goto("/wyy")

  await expect(page.locator("#main-content")).toBeVisible()
  await expect(page.getByRole("alertdialog", { name: "首次使用说明" })).toHaveCount(0)
  await page.getByRole("button", { name: "打开导航" }).click()
  const drawer = page.getByRole("dialog", { name: "音乐导航" })
  await expect(drawer.getByText("这是什么旋律", { exact: true })).toBeVisible()
  await expect(drawer.getByRole("link", { name: "这是什么旋律", exact: true })).toHaveCount(0)
  await expect(drawer.getByRole("link", { name: "为我推荐", exact: true })).toBeVisible()
})

test("loads all home recommendations and opens their detail pages", async ({ page }) => {
  const artist = { id: 12, name: "推荐歌手样例" }
  const mv = { id: 34, name: "推荐 MV 样例" }
  const radio = { id: 56, name: "推荐播客样例" }
  const album = { id: 78, name: "新碟样例" }
  await mountNeteaseFixture(page, ({ path, data }) => {
    switch (path) {
      case "/xeapi/personalized/playlist": return { code: 200, result: [{ id: 90, name: "推荐歌单样例" }] }
      case "/xeapi/v6/playlist/detail": return { code: 200, playlist: { id: data.id, name: "雷达歌单样例" } }
      case "/xeapi/artist/top": return { code: 200, artists: [artist] }
      case "/xeapi/mv/all": return { code: 200, data: [mv] }
      case "/xeapi/djradio/recommend/v1": return { code: 200, djRadios: [radio] }
      case "/xeapi/album/new": return { code: 200, albums: [album] }
      case "/xeapi/artist/head/info/get": return { code: 200, data: { artist } }
      case "/xeapi/v1/mv/detail": return { code: 200, data: mv }
      case "/xeapi/djradio/v2/get": return { code: 200, data: radio }
      case `/xeapi/v1/album/${album.id}`: return { code: 200, album, songs: [] }
      default: return { code: 200 }
    }
  })

  await page.goto("/wyy")
  const content = page.locator("#main-content")
  await expect(content.getByRole("heading", { level: 2 })).toHaveText([
    "推荐歌单", "雷达歌单", "歌手推荐", "推荐 MV", "推荐播客", "新碟上架",
  ])
  await expect(content.getByRole("region", { name: "推荐歌单", exact: true }).getByRole("link", { name: "推荐歌单样例" })).toBeVisible()
  await expect(content.getByRole("region", { name: "雷达歌单", exact: true }).getByRole("link")).toHaveCount(7)

  for (const [section, name, path] of [
    ["歌手推荐", artist.name, `/wyy/artist/songs?id=${artist.id}`],
    ["推荐 MV", mv.name, `/wyy/video?id=${mv.id}&type=mv&autoplay=0`],
    ["推荐播客", radio.name, `/wyy/radio?id=${radio.id}`],
    ["新碟上架", album.name, `/wyy/album?id=${album.id}`],
  ]) {
    const card = content.getByRole("region", { name: section, exact: true }).getByRole("link", { name, exact: true })
    await expect(card).toHaveAttribute("href", path)
    await card.click()
    await expect(content.getByRole("heading", { name, level: 1 })).toBeVisible()
    await page.getByRole("navigation", { name: "音乐导航" }).getByRole("link", { name: "为我推荐", exact: true }).click()
  }
})

test("loads existing preferences and clears them when resetting settings", async ({ page }) => {
  await mountNeteaseFixture(page)
  await page.addInitScript(() => {
    if (sessionStorage.getItem("seeded-preferences")) return
    localStorage.setItem("music.preferences", JSON.stringify({ theme: "dark" }))
    sessionStorage.setItem("seeded-preferences", "true")
  })
  await page.goto("/wyy/settings")
  await expect(page.locator('html')).toHaveAttribute('data-music-theme', 'dark')
  await page.getByRole("button", { name: "重置设置", exact: true }).click()
  await page.getByRole("alertdialog").getByRole("button", { name: "重置设置", exact: true }).click()
  await expect.poll(() => page.evaluate(() => localStorage.getItem("music.preferences"))).toBeNull()
  await page.reload()
  await expect(page.getByRole("button", { name: "重置设置", exact: true })).toBeVisible()
  await expect(page.getByRole("alertdialog", { name: "首次使用说明" })).toHaveCount(0)
})

test("platform deep links preserve query parameters and page anchors", async ({ page }) => {
  await mountNeteaseFixture(page, ({ path, data }) => path === "/xeapi/v6/playlist/detail"
    ? { code: 200, playlist: { id: data.id, name: "深链接歌单", tracks: [], trackIds: [] } }
    : { code: 200 })
  await page.goto("/wyy/history")
  await page.goto("/wyy/playlist?keep=1&id=42#main-content")
  await expect(page).toHaveURL("/wyy/playlist?keep=1&id=42#main-content")
  await expect(page.getByRole("heading", { name: "深链接歌单" })).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(/\/history$/)
  await page.evaluate(() => { location.hash = "main-content" })
  await expect(page).toHaveURL(/\/history#main-content$/)
})
