import { expect, test } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.route('**/api/netease/**', (route) => route.fulfill({ json: { code: 200, data: [] } }))
})

test('search, navigation, and theme preference survive normal application transitions', async ({ page }) => {
  await page.goto('/')
  const search = page.getByRole('textbox', { name: '搜索音乐' })
  await expect(search).toBeVisible()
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

test('sleep timer survives navigation and reload and can be cancelled', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '定时关闭', exact: true }).click()
  await page.getByRole('button', { name: '20 分钟', exact: true }).click()
  await expect(page.getByRole('spinbutton', { name: '时长（分钟）' })).toHaveValue('20')
  await page.getByRole('button', { name: '开始定时' }).click()
  await expect(page.getByRole('button', { name: /定时关闭 (19:59|20:00)/ })).toBeVisible()
  await page.getByRole('link', { name: '最近播放' }).click()
  await page.reload()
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
    await expect(page.getByRole('heading', { name: '发现音乐' })).toBeVisible()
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

test('searches settings across categories and opens the matching option', async ({ page }) => {
  await page.goto('/settings')
  const search = page.getByRole('searchbox', { name: '搜索设置' })
  await search.fill('Web Audio')
  await page.getByRole('link', { name: /Web Audio 延迟策略/ }).click()
  await expect(page).toHaveURL(/\/settings\/playback\?focus=/)
  await expect(page.getByRole('combobox', { name: 'Web Audio 延迟策略' })).toBeInViewport()
})

test('selecting the same settings result scrolls and highlights it again', async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 550 })
  await page.addInitScript(() => {
    document.addEventListener('animationstart', (event) => {
      const setting = event.target
      if (event.animationName === 'music-setting-focus' && setting instanceof HTMLElement && setting.dataset.settingName === '预载下一首歌曲') {
        const root = document.documentElement
        root.dataset.highlightCount = String(Number(root.dataset.highlightCount ?? 0) + 1)
      }
    })
  })
  await page.goto('/settings/playback')
  const search = page.getByRole('searchbox', { name: '搜索设置' })
  const result = page.getByRole('link', { name: /预载下一首歌曲/ })
  const setting = page.locator('[data-setting-name="预载下一首歌曲"]')

  await search.fill('预载下一首歌曲')
  await result.click()
  await expect(setting).toBeInViewport()
  await expect(page.locator('html')).toHaveAttribute('data-highlight-count', '1')
  const url = page.url()

  await page.locator('#main-content').evaluate((element) => element.scrollTo(0, 0))
  await expect(setting).not.toBeInViewport()
  await search.fill('预载下一首歌曲')
  await result.click()
  await expect(page).toHaveURL(url)
  await expect(setting).toBeInViewport()
  await expect(page.locator('html')).toHaveAttribute('data-highlight-count', '2')
})

test('developer code requires confirmation and is disabled after reloading', async ({ page }) => {
  await page.goto('/settings/appearance')
  await page.getByRole('button', { name: '启用开发者模式' }).click()
  await page.getByRole('button', { name: '启用', exact: true }).click()
  await page.getByLabel('自定义 JavaScript').fill('document.documentElement.dataset.localCustomScript = "active"')
  await page.getByRole('button', { name: '应用自定义代码' }).click()
  await expect(page.locator('html')).not.toHaveAttribute('data-local-custom-script', 'active')
  await page.getByRole('button', { name: '应用并重新加载' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-local-custom-script', 'active')
  await page.getByRole('button', { name: '关闭开发者模式' }).click()
  await expect(page.getByRole('button', { name: '启用开发者模式' })).toBeVisible()
  await expect(page.locator('html')).not.toHaveAttribute('data-local-custom-script', 'active')
})

test('quality preferences remove AI-enhanced levels while retaining Dolby', async ({ page }) => {
  await page.goto('/settings/playback')
  const quality = page.getByRole('combobox', { name: '在线歌曲音质' })
  await quality.click()
  await page.getByRole('option', { name: '超清母带' }).click()
  await expect(quality).toHaveText(/超清母带/)
  await page.getByRole('switch', { name: '隐藏 AI 增强音质' }).click()
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('music.preferences') ?? '{}'))).toMatchObject({ disableAiAudio: true, songLevel: 'hires' })
  await expect(quality).toHaveText(/高解析度无损/)
  await quality.click()
  await expect(page.getByRole('option', { name: '超清母带' })).toHaveCount(0)
  await expect(page.getByRole('option', { name: '杜比全景声' })).toBeVisible()
})

test('preserves query parameters on legacy route aliases and handles invalid routes', async ({ page }) => {
  await page.goto(`/search?${new URLSearchParams({ keyword: '夜曲' })}`)
  await expect(page).toHaveURL((url) => url.pathname === '/search/songs' && url.searchParams.get('keyword') === '夜曲')
  await expect(page.getByRole('textbox', { name: '搜索音乐' })).toHaveValue('夜曲')

  await page.goto('/playlist?id=%20')
  await expect(page).toHaveURL(/\/403$/)
  await expect(page.getByRole('heading', { name: '无法打开此页面' })).toBeVisible()

  await page.goto('/discover/unknown')
  await expect(page).toHaveURL(/\/404$/)
  await expect(page.getByRole('heading', { name: '找不到此页面' })).toBeVisible()
})
