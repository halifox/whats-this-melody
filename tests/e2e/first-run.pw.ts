import { expect, test } from "@playwright/test"
import { mountNeteaseFixture } from "./netease-fixture"

test("opens the player directly in a fresh browser", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await mountNeteaseFixture(page)
  await page.goto("/")

  await expect(page.locator("#main-content")).toBeVisible()
  await expect(page.getByRole("dialog", { name: "首次使用说明" })).toHaveCount(0)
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

  await page.goto("/")
  const content = page.locator("#main-content")
  await expect(content.getByRole("heading", { level: 2 })).toHaveText([
    "推荐歌单", "雷达歌单", "歌手推荐", "推荐 MV", "推荐播客", "新碟上架",
  ])
  await expect(content.getByRole("region", { name: "推荐歌单", exact: true }).getByRole("link", { name: "推荐歌单样例" })).toBeVisible()
  await expect(content.getByRole("region", { name: "雷达歌单", exact: true }).getByRole("link")).toHaveCount(7)

  for (const [section, name, path] of [
    ["歌手推荐", artist.name, `/artist?id=${artist.id}`],
    ["推荐 MV", mv.name, `/video?id=${mv.id}&type=mv`],
    ["推荐播客", radio.name, `/radio?id=${radio.id}`],
    ["新碟上架", album.name, `/album?id=${album.id}`],
  ]) {
    const card = content.getByRole("region", { name: section, exact: true }).getByRole("link", { name, exact: true })
    await expect(card).toHaveAttribute("href", path)
    await card.click()
    await expect(content.getByRole("heading", { name, level: 1 })).toBeVisible()
    await page.getByRole("navigation", { name: "音乐导航" }).getByRole("link", { name: "为我推荐", exact: true }).click()
  }
})
