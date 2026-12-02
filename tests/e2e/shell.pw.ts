import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.route('**/api/netease/**', (route) => route.fulfill({ json: { code: 200, data: [] } }))
})

test('search, navigation, and theme preference survive normal application transitions', async ({ page }) => {
  await page.goto('/')
  const search = page.getByRole('textbox', { name: '搜索音乐' })
  await page.keyboard.press('/')
  await expect(search).toBeFocused()
  await search.fill('夜曲')
  await search.press('Enter')
  await expect(page).toHaveURL(/\/search\/songs\?keyword=/)
  await page.getByRole('link', { name: '设置' }).click()
  await page.getByRole('link', { name: '外观' }).click()
  await page.getByRole('combobox', { name: '主题模式' }).click()
  await page.getByRole('option', { name: '深色', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-music-theme', 'dark')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-music-theme', 'dark')
  await page.getByRole('button', { name: '收起侧边栏' }).click()
  await expect(page.getByRole('button', { name: '展开侧边栏' })).toBeVisible()
  await page.getByRole('link', { name: '播客电台' }).click()
  await expect(page).toHaveURL(/\/radio-hot$/)
})

test('sleep timer can be configured, remains visible on another page, and can be cancelled', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '定时关闭', exact: true }).click()
  await page.getByRole('button', { name: '15 分钟', exact: true }).click()
  await expect(page.getByRole('spinbutton', { name: '时长（分钟）' })).toHaveValue('15')
  await page.getByRole('button', { name: '开始定时' }).click()
  await expect(page.getByRole('button', { name: /定时关闭 (14:59|15:00)/ })).toBeVisible()
  await page.getByRole('link', { name: '最近播放' }).click()
  await page.getByRole('button', { name: /定时关闭 \d+:\d+/ }).click()
  await page.getByRole('button', { name: '取消定时' }).click()
  await expect(page.getByRole('button', { name: '开始定时' })).toBeVisible()
})

test('mobile navigation reaches settings and dismisses the drawer', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: '打开导航' }).click()
  await page.getByRole('dialog').getByRole('link', { name: '设置' }).click()
  await expect(page.getByRole('heading', { name: '设置' })).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

for (const width of [390, 1440]) {
  test(`content has a gutter and a reachable player at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/discover')
    const content = page.locator('.music-page')
    await expect(content).toBeVisible()
    const metrics = await content.evaluate((element) => ({
      gutter: Number.parseFloat(getComputedStyle(element).paddingLeft),
      width: element.clientWidth,
      scrollWidth: element.scrollWidth,
    }))
    expect(metrics.gutter).toBeGreaterThanOrEqual(16)
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.width)
    await expect(page.getByRole('contentinfo', { name: '播放器' })).toBeInViewport()
  })
}
