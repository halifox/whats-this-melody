import { expect, test } from '@playwright/test'
import { mountNeteaseFixture } from './netease-fixture'

test.beforeEach(async ({ page }) => { await mountNeteaseFixture(page) })

for (const path of ['/404', '/this-page-does-not-exist', '/settings/not-real', '/settings/network/extra', '/discover/not-real', '/artist/not-real', '/search/not-real', '/like/not-real', '/streaming/not-real']) {
  test(`returns a real not-found response at ${path}`, async ({ page }) => {
    const response = await page.goto(path)
    expect(response?.status()).toBe(404)
    expect(new URL(page.url()).pathname).toBe(path)
    await expect(page.getByRole('heading', { level: 1, name: '找不到此页面' })).toBeVisible()
    await expect(page).toHaveTitle('找不到此页面 | 这是什么旋律')
    await expect(page.getByRole('link', { name: '返回首页', exact: true })).toBeVisible()
    expect(await page.getByRole('heading', { level: 1 }).evaluate((heading) => Number.parseFloat(getComputedStyle(heading).fontSize))).toBeGreaterThanOrEqual(24)
  })
}

for (const platform of ['qq', 'wyy']) {
  test(`invalid ${platform} addresses return 404 and offer the platform home`, async ({ page }) => {
    const response = await page.goto(`/${platform}/does-not-exist`)
    expect(response?.status()).toBe(404)
    await expect(page.getByRole('heading', { level: 1, name: '找不到此页面' })).toBeVisible()
    await page.getByRole('link', { name: '返回首页', exact: true }).click()
    await expect(page).toHaveURL(`/${platform}`)
  })
}

test('retains the missing-parameter alias with specific feedback', async ({ page }) => {
  await page.goto('/album?id=%20%20')
  await expect(page).toHaveURL(/\/403$/)
  await expect(page.getByText(/链接缺少必需参数或参数无效/)).toBeVisible()
  await expect(page).toHaveTitle('无法打开此页面 | 这是什么旋律')
})

test('retains the legacy server-error preview', async ({ page }) => {
  const response = await page.goto('/500')
  expect(response?.status()).toBe(500)
  await expect(page.getByRole('heading', { level: 1, name: '页面加载失败' })).toBeVisible()
  await expect(page).toHaveTitle('页面加载失败 | 这是什么旋律')
})
