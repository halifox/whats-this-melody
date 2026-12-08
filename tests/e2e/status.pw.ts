import { expect, test } from '@playwright/test'
import { mountNeteaseFixture } from './netease-fixture'

test.beforeEach(async ({ page }) => { await mountNeteaseFixture(page) })

test('the root remembers the last visited platform and defaults to cloud', async ({ page }) => {
  const firstVisit = await page.request.get('/', { maxRedirects: 0 })
  expect(firstVisit.status()).toBe(307)
  expect(firstVisit.headers().location).toBe('/wyy')
  expect(firstVisit.headers()['cache-control']).toContain('no-store')

  await page.goto('/qq/queue')
  const penguin = page.getByRole('button', { name: '切换音乐平台（当前：企鹅）' })
  await expect(penguin).toBeVisible()
  await page.goto('/')
  await expect(page).toHaveURL('/qq')

  await penguin.click()
  await page.getByRole('menuitem', { name: '云朵', exact: true }).click()
  await expect(page.getByRole('button', { name: '切换音乐平台（当前：云朵）' })).toBeVisible()
  await page.goto('/')
  await expect(page).toHaveURL('/wyy')
})

test('unprefixed application paths return 404 without a redirect', async ({ request }) => {
  for (const path of ['/history', '/settings', '/search/songs?keyword=fixture', '/now-playing', '/500']) {
    const response = await request.get(path, { maxRedirects: 0 })
    expect(response.status(), path).toBe(404)
    expect(response.headers().location, path).toBeUndefined()
  }
})

for (const path of ['/wyy/404', '/this-page-does-not-exist', '/wyy/settings/not-real', '/wyy/settings/network/extra', '/wyy/discover/not-real', '/wyy/artist/not-real', '/wyy/search/not-real', '/wyy/like/not-real', '/wyy/streaming/not-real']) {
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
  await page.goto('/wyy/album?id=%20%20')
  await expect(page).toHaveURL(/\/403$/)
  await expect(page.getByText(/链接缺少必需参数或参数无效/)).toBeVisible()
  await expect(page).toHaveTitle('无法打开此页面 | 这是什么旋律')
})

test('the cloud server-error preview returns HTTP 500', async ({ page }) => {
  const response = await page.goto('/wyy/500')
  expect(response?.status()).toBe(500)
  await expect(page).toHaveURL('/wyy/500')
  await expect(page.getByRole('heading', { level: 1, name: '页面加载失败' })).toBeVisible()
  await expect(page).toHaveTitle('页面加载失败 | 这是什么旋律')
})
