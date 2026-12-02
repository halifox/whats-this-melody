import { expect, test } from "@playwright/test"

test.use({ storageState: { cookies: [], origins: [] } })

test("first-use notice requires reaching the end and stays accepted after reload", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.route("**/api/netease/**", (route) => route.fulfill({ json: { code: 200, data: [] } }))
  await page.goto("/")

  const dialog = page.getByRole("dialog", { name: "首次使用说明" })
  const accept = dialog.getByRole("button", { name: "知晓并继续" })
  await expect(dialog).toBeVisible()
  await expect(accept).toBeDisabled()
  await page.keyboard.press("Escape")
  await page.mouse.click(8, 8)
  await expect(dialog).toBeVisible()

  await dialog.getByRole("button", { name: "跳到说明末尾" }).press("Enter")
  await expect(dialog.getByText("说明结束。")).toBeFocused()
  await expect(accept).toBeEnabled()
  await page.keyboard.press("Tab")
  await page.keyboard.press("Tab")
  await expect(accept).toBeFocused()
  await page.keyboard.press("Enter")
  await expect(dialog).toBeHidden()
  await page.reload()
  await expect(dialog).toBeHidden()
})
