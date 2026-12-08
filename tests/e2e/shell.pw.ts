import { expect, test } from '@playwright/test'
import { mountNeteaseFixture } from './netease-fixture'

const guestNavigation = [
  '为我推荐', '歌单广场', '排行榜', '最新音乐', '歌手', 'MV',
  '每日推荐', '私人漫游', '我喜欢的音乐', '我的收藏', '我的云盘', '最近播放', '播客电台',
]

test.beforeEach(async ({ page }) => {
  await mountNeteaseFixture(page)
})

test('search, navigation, and theme preference survive normal application transitions', async ({ page }) => {
  await page.goto('/wyy')
  await expect(page).toHaveURL('/wyy')
  const navigation = page.getByRole('navigation', { name: '音乐导航' })
  await expect(navigation.getByRole('link')).toHaveText(guestNavigation)
  const podcasts = navigation.locator(':scope > [aria-label="音乐库"] + [aria-label="播客"]')
  await expect(podcasts.getByRole('link', { name: '播客电台', exact: true })).toBeVisible()
  await expect(page.getByText('这是什么旋律', { exact: true })).toBeVisible()
  await expect(page).toHaveTitle('为我推荐 | 这是什么旋律')
  await expect(navigation.getByRole('link', { name: '为我推荐', exact: true })).toHaveAttribute('aria-current', 'page')
  const footer = page.getByLabel('账号与设置')
  await expect(footer.getByRole('link', { name: '设置', exact: true })).toBeVisible()
  await expect(footer.getByRole('button', { name: '登录', exact: true })).toBeVisible()
  await expect(navigation.getByRole('link', { name: '设置', exact: true })).toHaveCount(0)
  await expect(navigation.getByRole('link', { name: '正在播放', exact: true })).toHaveCount(0)
  const search = page.getByRole('combobox', { name: '搜索音乐' })
  await expect(search).toBeVisible()
  await page.keyboard.press('/')
  await expect(search).toBeFocused()
  await search.fill('夜曲')
  await search.press('Enter')
  await expect(page).toHaveURL(/\/search\/songs\?keyword=/)
  await expect(page).toHaveTitle('搜索 | 这是什么旋律')
  await page.getByRole('link', { name: '设置' }).click()
  await page.getByRole('link', { name: '外观' }).click()
  await expect(page).toHaveTitle('设置 | 这是什么旋律')
  await page.getByRole('group', { name: '主题模式' }).getByRole('button', { name: '深色', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-music-theme', 'dark')
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-music-theme', 'dark')
  await page.getByRole('button', { name: '收起侧边栏' }).click()
  await expect(page.getByRole('button', { name: '展开侧边栏' })).toBeVisible()
  await expect(footer.getByRole('link', { name: '设置', exact: true })).toBeVisible()
  await expect(footer.getByRole('button', { name: '登录', exact: true })).toBeVisible()
  await page.getByRole('link', { name: '播客电台' }).click()
  await expect(page).toHaveURL(/\/radio-hot$/)
  await expect(page).toHaveTitle('播客电台 | 这是什么旋律')
  await expect(page.getByRole('heading', { name: '播客电台', exact: true })).toBeVisible()
  await navigation.getByRole('link', { name: '歌单广场', exact: true }).click()
  await expect(page).toHaveTitle('歌单广场 | 这是什么旋律')
  await navigation.getByRole('link', { name: 'MV', exact: true }).click()
  await expect(page).toHaveURL('/wyy/discover/mvs')
  await navigation.getByRole('link', { name: '最近播放', exact: true }).click()
  await expect(page).toHaveTitle('最近播放 | 这是什么旋律')
})

test('guests can open account-dependent pages from the sidebar and reach the login dialog', async ({ page }) => {
  await page.goto('/wyy')
  const navigation = page.getByRole('navigation', { name: '音乐导航' })
  const main = page.locator('#main-content')
  const prompt = main.locator('[data-login-required]')
  for (const [name, path, destination = path] of [
    ['每日推荐', '/wyy/daily-songs'],
    ['私人漫游', '/wyy/personal-fm'],
    ['我喜欢的音乐', '/wyy/like-songs'],
    ['我的云盘', '/wyy/cloud'],
    ['我的收藏', '/wyy/like/playlists'],
  ]) {
    const link = navigation.getByRole('link', { name, exact: true })
    await expect(link).toHaveAttribute('href', path)
    await link.click()
    await expect(page).toHaveURL(destination)
    await expect(link).toHaveAttribute('aria-current', 'page')
    await expect(main.getByRole('heading', { name, exact: true })).toBeVisible()
    await expect(prompt).toHaveAttribute('data-slot', 'card')
    await expect(prompt.getByText('登录后即可查看', { exact: true })).toBeVisible()
  }
  await prompt.getByRole('button', { name: '登录', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '登录网易云音乐' })).toBeVisible()
})

test('sleep timer survives navigation and reload and can be cancelled', async ({ page }) => {
  await page.goto('/wyy')
  const legacyDeadline = Date.now() + 300_000
  await page.evaluate((deadline) => localStorage.setItem('music.sleep-timer', JSON.stringify({ minutes: 5, deadline, finishTrack: false })), legacyDeadline)
  await page.reload()
  await page.getByRole('button', { name: /定时关闭 [45]:\d+/ }).click()
  await page.getByRole('button', { name: '取消定时' }).click()
  const minutes = page.getByRole('spinbutton', { name: '时长（分钟）' })
  await expect(minutes).toHaveValue('5')
  await expect(page.getByRole('switch', { name: '播放完当前歌曲再暂停' })).not.toBeChecked()
  await minutes.fill('121')
  await page.getByRole('button', { name: '开始定时' }).click()
  await expect(minutes).toHaveAttribute('aria-invalid', 'true')
  await expect(page.getByText('请输入 1 到 120 之间的整数分钟数')).toBeVisible()
  await page.getByRole('button', { name: '20 分钟', exact: true }).click()
  await expect(minutes).toHaveValue('20')
  await page.getByRole('button', { name: '开始定时' }).click()
  await expect(page.getByRole('button', { name: /定时关闭 (19:59|20:00)/ })).toBeVisible()
  await page.getByRole('navigation', { name: '音乐导航' }).getByRole('link', { name: '最近播放', exact: true }).click()
  await page.reload()
  await page.getByRole('button', { name: /定时关闭 \d+:\d+/ }).click()
  await page.getByRole('button', { name: '取消定时' }).click()
  await expect(page.getByRole('button', { name: '开始定时' })).toBeVisible()
})

test('mobile navigation reaches settings and dismisses the drawer', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/wyy')
  const trigger = page.getByRole('button', { name: '打开导航' })
  await trigger.click()
  const drawer = page.getByRole('dialog')
  const navigation = drawer.getByRole('navigation', { name: '音乐导航' })
  await expect(navigation.getByRole('link')).toHaveText(guestNavigation)
  const podcasts = navigation.locator(':scope > [aria-label="音乐库"] + [aria-label="播客"]')
  await expect(podcasts.getByRole('link', { name: '播客电台', exact: true })).toBeVisible()
  await expect(drawer.getByRole('link', { name: '设置', exact: true })).toHaveCount(1)
  await expect(drawer.getByLabel('账号与设置').getByRole('button', { name: '登录', exact: true })).toBeVisible()
  await expect(drawer.getByRole('link', { name: '正在播放', exact: true })).toHaveCount(0)
  await drawer.getByRole('link', { name: '设置' }).click()
  await expect(page.getByRole('heading', { name: '设置' })).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  await trigger.click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(trigger).toBeFocused()
})

test('navigates search suggestions with arrows and submits free text', async ({ page }) => {
  await mountNeteaseFixture(page, ({ path }) => path.endsWith('/search/suggest/keyword')
    ? { code: 200, result: { allMatch: [{ keyword: '第一条建议' }, { keyword: '第二条建议' }] } }
    : { code: 200 })
  await page.goto('/wyy')
  await page.keyboard.press('/')
  const search = page.getByRole('combobox', { name: '搜索音乐' })
  await search.fill('验收')
  const first = page.getByRole('option', { name: '第一条建议' })
  const second = page.getByRole('option', { name: '第二条建议' })
  await expect(first).toBeVisible()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: '清空搜索' })).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(search).toBeFocused()
  await expect(search).toHaveAttribute('aria-expanded', 'true')
  await search.press('ArrowDown')
  await expect(search).toHaveAttribute('aria-activedescendant', (await first.getAttribute('id'))!)
  await search.press('ArrowDown')
  await expect(search).toHaveAttribute('aria-activedescendant', (await second.getAttribute('id'))!)
  await search.press('Enter')
  await expect(page).toHaveURL(/\/search\/songs\?keyword=/)
  expect(new URL(page.url()).searchParams.get('keyword')).toBe('第二条建议')

  await search.fill('任意关键词')
  await expect(first).toBeVisible()
  await search.press('Enter')
  await expect.poll(() => new URL(page.url()).searchParams.get('keyword')).toBe('任意关键词')
})

for (const width of [390, 1440]) {
  test(`content has a gutter and a reachable player at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/wyy/discover/playlists')
    await expect(page.getByRole('heading', { name: '歌单广场', exact: true })).toBeVisible()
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
  await page.goto('/wyy/settings')
  const search = page.getByRole('searchbox', { name: '搜索设置' })
  await search.fill('播放')
  const results = page.getByRole('navigation', { name: '设置搜索结果' }).getByRole('link')
  await expect(results.nth(1)).toBeVisible()
  await search.press('ArrowDown')
  await expect(results.first()).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect(results.nth(1)).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(results).toHaveCount(0)
  await expect(search).toBeFocused()
  await search.fill('Web Audio')
  await expect(page.getByRole('link', { name: /Web Audio 延迟策略/ })).toBeVisible()
  await search.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/\/settings\/playback\?focus=/)
  await expect(page.getByRole('group', { name: 'Web Audio 延迟策略' })).toBeInViewport()
})

for (const theme of ['light', 'dark', 'system'] as const) {
  test(`legacy accent settings keep official b0 tokens in ${theme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.addInitScript((theme) => localStorage.setItem('music.preferences', JSON.stringify({
      theme, accent: '#ffffff', playerFollowCoverColor: true, playerBackgroundType: 'color',
    })), theme)
    await page.goto('/wyy/settings/appearance')
    await expect(page.locator('html')).toHaveAttribute('data-music-theme', theme === 'light' ? 'light' : 'dark')
    await expect(page.locator('html')).not.toHaveAttribute('data-theme-tint')
    await expect(page.getByLabel('自定义主题色', { exact: true })).toHaveCount(0)
    await expect(page.getByRole('group', { name: '主题色来源' }).getByRole('button', { name: '默认', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByText('播放器主色跟随封面', { exact: true })).toHaveCount(0)
    await expect(page.getByRole('group', { name: '播放器背景', exact: true }).getByRole('button', { name: '封面主色' })).toHaveAttribute('aria-pressed', 'true')
    const tokens = () => page.evaluate(() => {
      const { style } = document.documentElement
      return ['--primary', '--primary-foreground', '--sidebar-primary', '--sidebar-primary-foreground', '--ring', '--sidebar-ring']
        .map((name) => style.getPropertyValue(name))
    })
    await expect.poll(tokens).toEqual(['', '', '', '', '', ''])
    if (theme === 'system') {
      await page.emulateMedia({ colorScheme: 'light' })
      await expect(page.locator('html')).toHaveAttribute('data-music-theme', 'light')
      await expect.poll(tokens).toEqual(['', '', '', '', '', ''])
    }
    const search = page.getByRole('searchbox', { name: '搜索设置' })
    await search.fill('主题色')
    await expect(page.getByRole('navigation', { name: '设置搜索结果' }).getByRole('link', { name: /主题色/ })).toHaveText([
      '主题色来源 · 外观', '自定义主题色 · 外观',
    ])
    await search.fill('播放器主色跟随封面')
    await expect(page.getByRole('navigation', { name: '设置搜索结果' }).getByRole('link', { name: /播放器主色跟随封面/ })).toHaveCount(0)
  })
}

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
  await page.goto('/wyy/settings/playback')
  const search = page.getByRole('searchbox', { name: '搜索设置' })
  const result = page.getByRole('navigation', { name: '设置搜索结果' }).getByRole('link', { name: /预载下一首歌曲/ })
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
  await page.goto('/wyy/settings/appearance')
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

test('validates network settings and keeps Last.fm credentials across authorization', async ({ page }) => {
  const methods: string[] = []
  await page.route('https://ws.audioscrobbler.com/2.0/**', async (route) => {
    const url = new URL(route.request().url())
    const method = url.searchParams.get('method')
    methods.push(method ?? '')
    expect(url.searchParams.get('api_key')).toBe('test-key')
    if (method === 'auth.getSession') expect(url.searchParams.get('token')).toBe('fixture-token')
    await route.fulfill({ json: method === 'auth.getToken' ? { token: 'fixture-token' } : { session: { key: 'fixture-session', name: 'fixture-account' } } })
  })
  await page.goto('/wyy/settings/network')

  await page.getByRole('switch', { name: '使用真实 IP 地址' }).click()
  const ip = page.getByRole('textbox', { name: '真实 IP 地址' })
  await ip.fill('invalid')
  await ip.press('Enter')
  await expect(page.getByText('请输入有效的 IPv4 或 IPv6 地址')).toBeVisible()
  await ip.fill(' 2001:db8::1 ')
  await ip.press('Enter')

  await page.getByRole('switch', { name: '启用 Last.fm' }).click()
  await page.getByLabel('API Key').fill(' test-key ')
  await page.getByLabel('API Secret').fill(' test-secret ')
  await page.reload()
  await expect(ip).toHaveValue('2001:db8::1')
  await expect(page.getByLabel('API Key')).toHaveValue('test-key')
  await expect(page.getByLabel('API Secret')).toHaveValue('test-secret')
  await page.getByRole('button', { name: '准备授权' }).click()
  const authorize = page.getByRole('link', { name: '在 Last.fm 授权' })
  await expect(authorize).toHaveAttribute('href', /token=fixture-token/)
  await page.getByRole('button', { name: '授权完成，连接账号' }).click()
  await expect(page.getByRole('status').filter({ hasText: '已连接 fixture-account' })).toBeVisible()
  expect(methods).toEqual(['auth.getToken', 'auth.getSession'])
  await page.reload()
  await expect(page.getByText('fixture-account', { exact: true })).toBeVisible()
  await expect(page.getByLabel('API Key')).toBeDisabled()
  await page.getByRole('button', { name: '断开连接' }).click()
  await expect(page.getByLabel('API Key')).toBeEnabled()
})

test('quality preferences remove AI-enhanced levels while retaining Dolby', async ({ page }) => {
  await page.goto('/wyy/settings/playback')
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

test('a submitted search drops the previous query and fragment while preserving browser history', async ({ page }) => {
  await page.goto('/wyy/search/songs?keyword=old&keep=1#fragment')
  const search = page.getByRole('combobox', { name: '搜索音乐' })
  await search.fill('夜曲')
  await search.press('Enter')
  await expect(page).toHaveURL((url) =>
    url.pathname === '/wyy/search/songs' && url.searchParams.get('keyword') === '夜曲' &&
    !url.searchParams.has('keep') && !url.hash,
  )
  await page.goBack()
  await expect(page).toHaveURL(/\/search\/songs\?keyword=old&keep=1#fragment$/)
  await page.goForward()
  await expect(page).toHaveURL((url) => url.searchParams.get('keyword') === '夜曲')
})

test('pushes discover filters into browser history while preserving unrelated query parameters', async ({ page }) => {
  await page.goto('/wyy/discover/playlists?cat=%E5%85%A8%E9%83%A8&tag=1&tag=2')
  const highQuality = page.getByRole('button', { name: '精品歌单' })
  await expect(highQuality).toHaveAttribute('aria-pressed', 'false')
  await highQuality.click()
  await expect(page).toHaveURL((url) =>
    url.searchParams.get('cat') === '全部' &&
    url.searchParams.get('hq') === 'true' &&
    url.searchParams.getAll('tag').join(',') === '1,2',
  )
  await page.goBack()
  await expect(highQuality).toHaveAttribute('aria-pressed', 'false')
  await expect(page).toHaveURL((url) => !url.searchParams.has('hq'))
  await page.goForward()
  await expect(highQuality).toHaveAttribute('aria-pressed', 'true')
  const sidebar = page.getByRole('navigation', { name: '音乐导航', exact: true })
  await sidebar.getByRole('link', { name: '歌手', exact: true }).click()
  await expect(page).toHaveURL(/\/discover\/artists$/)
  await expect(page.getByRole('heading', { name: '歌手', exact: true })).toBeVisible()
  await expect(page.getByRole('navigation', { name: '内容分类', exact: true })).toHaveCount(0)
})

test('preserves query parameters on platform routes and handles invalid routes', async ({ page }) => {
  await page.goto(`/wyy/search/songs?${new URLSearchParams({ keyword: '夜曲' })}`)
  await expect(page).toHaveURL((url) => url.pathname === '/wyy/search/songs' && url.searchParams.get('keyword') === '夜曲')
  await expect(page.getByRole('combobox', { name: '搜索音乐' })).toHaveValue('夜曲')

  await page.goto('/wyy/playlist?id=%20')
  await expect(page).toHaveURL(/\/403$/)
  await expect(page.getByRole('heading', { name: '无法打开此页面' })).toBeVisible()

  await page.goto('/wyy/discover/unknown')
  await expect(page).toHaveURL('/wyy/discover/unknown')
  await expect(page.getByRole('heading', { name: '找不到此页面' })).toBeVisible()
})


test('keyboard skips navigation and browser directions follow known entries', async ({ page }) => {
  await page.goto('/wyy')
  // Keep the Next.js development toolbar out of the application's tab order.
  await page.addStyleTag({ content: 'nextjs-portal { display: none !important }' })
  await expect(page.getByRole('button', { name: '前进', exact: true })).toBeDisabled()
  await page.keyboard.press('Tab')
  const skip = page.getByRole('link', { name: '跳至主内容' })
  await expect(skip).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('#main-content')).toBeFocused()
  await expect(page).toHaveURL('/wyy')
  await page.getByRole('navigation', { name: '音乐导航' }).getByRole('link', { name: '最近播放', exact: true }).click()
  await expect(page.getByRole('button', { name: '返回', exact: true })).toBeEnabled()
  await page.getByRole('button', { name: '返回', exact: true }).click()
  await expect(page).toHaveURL('/wyy')
  await expect(page.getByRole('button', { name: '前进', exact: true })).toBeEnabled()
})

test('search history clearing remains an action outside suggestion options', async ({ page }) => {
  await page.goto('/wyy')
  const search = page.getByRole('combobox', { name: '搜索音乐' })
  await search.fill('历史测试')
  await search.press('Enter')
  await search.fill('')
  await search.focus()
  const clear = page.getByRole('button', { name: '清除搜索历史' })
  await expect(clear).toBeVisible()
  await expect(page.getByRole('option', { name: '清除搜索历史' })).toHaveCount(0)
  await clear.click()
  const confirm = page.getByRole('alertdialog', { name: '清除搜索历史' })
  await expect(confirm).toBeVisible()
  await confirm.getByRole('button', { name: '取消' }).click()
  await expect(search).toBeFocused()
  await expect(page.getByRole('option', { name: '历史测试', exact: true })).toBeVisible()
  await clear.click()
  await confirm.getByRole('button', { name: '确认清除' }).click()
  await expect(page.getByRole('option', { name: '历史测试', exact: true })).toHaveCount(0)
  await expect(search).toBeFocused()
})


test('mobile footer login opens one accessible login dialog after closing navigation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/wyy')
  await page.getByRole('button', { name: '打开导航' }).click()
  await page.getByRole('dialog', { name: '音乐导航' }).getByLabel('账号与设置').getByRole('button', { name: '登录', exact: true }).click()
  const login = page.getByRole('dialog', { name: '登录网易云音乐' })
  await expect(login).toBeVisible()
  await expect(page.getByRole('dialog', { name: '音乐导航' })).toHaveCount(0)
  await login.getByRole('tab', { name: 'Cookie', exact: true }).click()
  await expect(login.getByLabel('网易云音乐 Cookie')).toBeEditable()
  await page.keyboard.press('Escape')
  await expect(login).toHaveCount(0)
  await expect(page.getByRole('contentinfo', { name: '播放器' })).toBeInViewport()
})

test('signed-in sidebar footer keeps account identity, navigation and add-account actions on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => localStorage.setItem('music.library.active', JSON.stringify({
    mode: 'cookie', profile: { id: '1', name: '页脚账号' },
    cookie: 'MUSIC_U=footer-test-only;os=pc;', refreshedAt: Date.now(),
  })))
  await mountNeteaseFixture(page, ({ path }) => path.endsWith('/w/nuser/account/get')
    ? { code: 200, profile: { userId: 1, nickname: '页脚账号' } }
    : { code: 200, ids: [], playlist: [], data: [] })
  await page.goto('/wyy')
  await page.getByRole('button', { name: '打开导航' }).click()
  const drawer = page.getByRole('dialog', { name: '音乐导航' })
  const account = drawer.getByLabel('账号与设置').getByRole('button', { name: '账号菜单' })
  await expect(account.getByText('页脚账号', { exact: true })).toBeVisible()
  await expect(account.locator('[data-slot="avatar"]')).toBeVisible()
  await account.click()
  await expect(page.getByRole('menuitem', { name: '添加账号', exact: true })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: '退出登录', exact: true })).toBeVisible()
  await page.getByRole('menuitem', { name: '我的歌单', exact: true }).click()
  await expect(page).toHaveURL(/\/like\/playlists$/)
  await expect(drawer).toHaveCount(0)
  await page.getByRole('button', { name: '打开导航' }).click()
  await drawer.getByRole('button', { name: '账号菜单' }).click()
  await page.getByRole('menuitem', { name: '添加账号', exact: true }).click()
  await expect(page.getByRole('dialog', { name: '添加账号', exact: true })).toBeVisible()
  await expect(drawer).toHaveCount(0)
})

test('the sidebar shows account playlists with the retired local playlist preference', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('music.preferences', JSON.stringify({ state: { playlistMode: 'local' }, version: 0 }))
    localStorage.setItem('music.library.active', JSON.stringify({
      mode: 'cookie', profile: { id: '1', name: '歌单账号' },
      cookie: 'MUSIC_U=playlist-test-only;os=pc;', refreshedAt: Date.now(),
    }))
  })
  const owned = { id: 501, name: '账号自建歌单', creator: { userId: 1 } }
  const saved = { id: 502, name: '账号收藏歌单', creator: { userId: 2 } }
  await mountNeteaseFixture(page, ({ path, data }) => {
    if (path.endsWith('/w/nuser/account/get')) return { code: 200, profile: { userId: 1, nickname: '歌单账号' } }
    if (path.endsWith('/user/playlist')) return { code: 200, playlist: [owned, saved] }
    if (path.endsWith('/playlist/detail') && String(data.id) === String(owned.id)) {
      return { code: 200, playlist: { ...owned, tracks: [] } }
    }
    return { code: 200, data: [] }
  })

  await page.goto('/wyy/discover/playlists')
  const navigation = page.getByRole('navigation', { name: '音乐导航' })
  const created = navigation.getByRole('group', { name: '创建的歌单' })
  await expect(navigation.getByRole('group', { name: '收藏的歌单' }).getByRole('link', { name: saved.name })).toBeVisible()
  await expect(navigation.getByRole('button', { name: '切换歌单来源' })).toHaveCount(0)
  await expect(navigation.getByRole('group', { name: '本地歌单' })).toHaveCount(0)
  await created.getByRole('button', { name: '新建歌单' }).click()
  await expect(page.getByRole('dialog', { name: '新建歌单' })).toBeVisible()
  await page.keyboard.press('Escape')
  await created.getByRole('link', { name: owned.name }).click()
  await expect(page.getByRole('heading', { name: owned.name })).toBeVisible()
})

for (const width of [390, 1440]) {
  test(`recommendations wrap and daily songs are reachable from the sidebar at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.addInitScript(() => localStorage.setItem('music.library.active', JSON.stringify({
      mode: 'cookie', profile: { id: '1', name: '推荐账号' },
      cookie: 'MUSIC_U=recommendations-test-only;', refreshedAt: Date.now(),
    })))
    const entries = Array.from({ length: 12 }, (_, index) => ({
      id: index + 100, name: `推荐样例 ${index + 1}`, trackCount: 80, playCount: 15_000,
    }))
    await mountNeteaseFixture(page, ({ path, data }) => {
      switch (path) {
        case '/xeapi/w/nuser/account/get': return { code: 200, profile: { userId: 1, nickname: '推荐账号' } }
        case '/xeapi/personalized/playlist': return { code: 200, result: entries }
        case '/xeapi/v6/playlist/detail': {
          const entry = entries.find(({ id }) => String(id) === data.id)
          const tracks = entry ? [{ id: 901, name: '歌单歌曲样例' }] : []
          return { code: 200, playlist: { id: data.id, name: entry?.name ?? '雷达样例', trackCount: tracks.length, tracks } }
        }
        case '/xeapi/artist/top': return { code: 200, artists: entries }
        case '/xeapi/mv/all': return { code: 200, data: entries }
        case '/xeapi/djradio/recommend/v1': return { code: 200, djRadios: entries }
        case '/xeapi/album/new': return { code: 200, albums: entries }
        case '/xeapi/v3/discovery/recommend/songs': return { code: 200, data: { dailySongs: [{ id: 900, name: '每日歌曲样例' }] } }
        default: return { code: 200, ids: [], playlist: [], data: [] }
      }
    })
    await page.goto('/wyy')
    const content = page.locator('#main-content')
    for (const name of ['专属歌单', '雷达歌单', '歌手推荐', '推荐 MV', '推荐播客', '新碟上架']) {
      const section = content.getByRole('region', { name, exact: true })
      const cards = section.getByRole('list').getByRole('listitem')
      const capacity = name === '推荐 MV' ? (width === 390 ? 2 : 8) : (width === 390 ? 4 : 10)
      await expect(cards).toHaveCount(Math.min(capacity, name === '雷达歌单' ? 7 : entries.length))
      const rows = await cards.evaluateAll((items) => new Set(items.map((item) => item.getBoundingClientRect().top)).size)
      expect(rows).toBeLessThanOrEqual(2)
      expect(await section.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0)
    }
    await expect(content.getByRole('heading', { name: '我的音乐', exact: true })).toHaveCount(0)

    const playlists = content.getByRole('region', { name: '专属歌单', exact: true })
    const browse = playlists.getByRole('link', { name: '浏览歌单广场' })
    await expect(browse).toHaveAttribute('href', '/wyy/discover/playlists')
    const firstCard = playlists.getByRole('listitem').first()
    await expect(firstCard.getByRole('link')).toHaveCount(1)
    await expect(firstCard.getByRole('button')).toHaveCount(0)
    await expect(firstCard.getByText('80 首', { exact: true })).toBeVisible()

    const artist = content.getByRole('region', { name: '歌手推荐', exact: true }).getByRole('listitem').first()
    const coverSize = (element: Element) => [element.clientWidth, element.clientHeight]
    const playlistCoverSize = await firstCard.locator('[data-slot="card-content"] > .aspect-square').evaluate(coverSize)
    expect(await artist.locator('[data-slot="avatar"]').evaluate(coverSize)).toEqual(playlistCoverSize)

    await playlists.getByRole('button', { name: '展开专属歌单' }).click()
    await expect(playlists.getByRole('button', { name: '收起专属歌单' })).toHaveAttribute('aria-expanded', 'true')
    await expect(playlists.getByRole('listitem')).toHaveCount(entries.length)
    const last = entries[entries.length - 1]
    const lastCard = playlists.getByRole('link', { name: last.name, exact: true })
    await lastCard.scrollIntoViewIfNeeded()
    const previousTop = await content.evaluate((element) => element.scrollTop)
    expect(previousTop).toBeGreaterThan(0)
    await lastCard.click()
    await expect(content.getByRole('heading', { name: last.name, level: 1 })).toBeVisible()
    await expect(content.getByRole('button', { name: '播放全部' })).toBeVisible()
    await content.getByRole('button', { name: '更多操作' }).click()
    await expect(page.getByRole('menuitem', { name: '复制分享链接' })).toBeVisible()
    await expect(page.getByRole('menuitem', { name: '复制 ID' })).toBeVisible()
    await page.keyboard.press('Escape')
    if (width === 390) await page.goBack()
    else await page.getByRole('button', { name: '返回', exact: true }).click()
    await expect(lastCard).toBeInViewport()
    await expect.poll(() => content.evaluate((element) => element.scrollTop)).toBeCloseTo(previousTop, 0)
    await playlists.getByRole('button', { name: '收起专属歌单' }).click()
    await expect(lastCard).toHaveCount(0)

    const drawer = page.getByRole('dialog', { name: '音乐导航' })
    if (width === 390) await page.getByRole('button', { name: '打开导航' }).click()
    const daily = page.getByRole('navigation', { name: '音乐导航' }).getByRole('link', { name: '每日推荐', exact: true })
    await daily.click()
    await expect(page).toHaveURL(/\/daily-songs$/)
    await expect(content.getByRole('heading', { name: '每日推荐', level: 1 })).toBeVisible()
    await expect(content.getByText('每日歌曲样例', { exact: true })).toBeVisible()
    const songHeader = content.getByRole('heading', { name: '歌曲', level: 2, exact: true })
    const headerBounds = await songHeader.boundingBox()
    const countBounds = await content.getByText('1 首', { exact: true }).boundingBox()
    await expect(content.getByRole('button', { name: '刷新', exact: true })).toHaveCount(0)
    expect(headerBounds).not.toBeNull()
    expect(countBounds).not.toBeNull()
    if (headerBounds && countBounds) {
      expect(countBounds.x).toBeGreaterThanOrEqual(headerBounds.x + headerBounds.width)
    }
    await expect(content.getByRole('toolbar', { name: '歌曲列表操作' }).getByRole('button', { name: '播放全部' })).toBeVisible()
    if (width === 390) await expect(drawer).toHaveCount(0)
    else await expect(daily).toHaveAttribute('aria-current', 'page')
  })

  test(`inset shell keeps toolbar, scroll region and player in one panel at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.goto('/wyy/settings/playback')
    const panel = page.locator('[data-slot="sidebar-inset"]')
    await expect(page.getByRole('main')).toHaveCount(1)
    await expect(panel.locator(':scope > header')).toBeVisible()
    await expect(panel.locator(':scope > #main-content')).toBeVisible()
    await expect(panel.getByRole('contentinfo', { name: '播放器' })).toBeInViewport()
    const layout = await panel.evaluate((element) => {
      const rect = element.getBoundingClientRect()
      return {
        top: rect.top, bottom: innerHeight - rect.bottom,
        radius: Number.parseFloat(getComputedStyle(element).borderTopLeftRadius),
        sibling: element.previousElementSibling?.getAttribute('data-variant'),
      }
    })
    if (width >= 768) {
      expect(layout.sibling).toBe('inset')
      expect(layout.top).toBeGreaterThanOrEqual(8)
      expect(layout.bottom).toBeGreaterThanOrEqual(8)
      expect(layout.radius).toBeGreaterThan(0)
      await page.getByRole('button', { name: '收起侧边栏' }).click()
      await expect(page.getByRole('button', { name: '展开侧边栏' })).toBeVisible()
      await expect(panel.getByRole('contentinfo', { name: '播放器' })).toBeInViewport()
    } else {
      expect(layout.top).toBe(0)
      expect(layout.bottom).toBe(0)
      await page.getByRole('button', { name: '打开导航' }).click()
      await expect(page.getByRole('dialog', { name: '音乐导航' })).toBeVisible()
      await page.keyboard.press('Escape')
    }
    const scroll = page.locator('#main-content')
    await scroll.evaluate((element) => element.scrollTo(0, element.scrollHeight))
    await expect.poll(() => scroll.evaluate((element) => element.scrollTop)).toBeGreaterThan(0)
    await expect(panel.locator(':scope > header')).toBeInViewport()
    await expect(panel.getByRole('contentinfo', { name: '播放器' })).toBeInViewport()
  })
}
