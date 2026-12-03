import { expect, test } from "@playwright/test"
import { mountNeteaseFixture } from "./netease-fixture"

test("opens the player directly in a fresh browser", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await mountNeteaseFixture(page)
  await page.goto("/")

  await expect(page.locator("#main-content")).toBeVisible()
  await expect(page.getByRole("dialog", { name: "首次使用说明" })).toHaveCount(0)
})
