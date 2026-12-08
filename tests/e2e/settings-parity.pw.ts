import { expect, test } from '@playwright/test'
import { mountNeteaseFixture } from './netease-fixture'

// A three-frame silent VP8 clip generated from a 16 px solid color.
const tinyWebm = Buffer.from(
  'GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAAI8EU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZU' +
  'rmtTrIHWTbuMU6uEElTDZ1OsggEyTbuMU6uEHFO7a1OsggIm7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' +
  'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsCrXsYMPQkBNgIxM' +
  'YXZmNjMuMS4xMDJXQYxMYXZmNjMuMS4xMDJEiYhAXgAAAAAAABZUrmvXrgEAAAAAAABO14EBc8WIGmJhIjXGPUWcgQAitZyDdW5k' +
  'iIEAhoVWX1ZQOIOBASPjg4QCYloA4JCwgRC6gRCagQJVsIRVuYEBVe6BAOwBAAAAAAAAAgAAElTDZ/pzc59jwIBnyJlFo4dFTkNP' +
  'REVSRIeMTGF2ZjYzLjEuMTAyc3PVY8CLY8WIGmJhIjXGPUVnyKBFo4dFTkNPREVSRIeTTGF2YzYzLjEuMTAyIGxpYnZweGfIoUWj' +
  'iERVUkFUSU9ORIeTMDA6MDA6MDAuMTIwMDAwMDAwAB9DtnXw54EAo72BAACA8AIAnQEqEAAQAABHCIWFiIWEiAICAnWqA/gD+gIN' +
  'TRgA/v1u8//jmTcwxP+Obf/xYTwOKMj/8VEAo5WBACgAsQEABRCsABgAGFgv9AAIAACjlYEAUACxAQAFEKwAGAAYWC/0AAgAABxT' +
  'u2uRu4+zgQC3iveBAfGCAbHwgQM=',
  'base64',
)
const onePixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGM44xIKAANFAWaRZTbFAAAAAElFTkSuQmCC', 'base64')

test('optional global tint and background persist, and reset removes both', async ({ page }) => {
  await mountNeteaseFixture(page)
  await page.goto('/wyy/settings/appearance')
  const root = page.locator('html')
  const primary = () => root.evaluate((node) => getComputedStyle(node).getPropertyValue('--primary').trim())
  const defaultPrimary = await primary()
  await page.getByRole('group', { name: '主题色来源' }).getByRole('button', { name: '自定义' }).click()
  const color = page.getByLabel('自定义主题色')
  await color.fill('#336699')
  await page.getByRole('switch', { name: '全局着色' }).click()
  await expect(root).toHaveAttribute('data-theme-tint', 'global')
  await expect.poll(primary).not.toBe(defaultPrimary)
  await page.getByRole('combobox', { name: '主题变体' }).click()
  await page.getByRole('option', { name: '第三色' }).click()
  await expect(root).toHaveAttribute('data-theme-variant', 'tertiary')

  const file = page.getByLabel('选择背景文件')
  await file.setInputFiles({ name: 'bad.txt', mimeType: 'text/plain', buffer: Buffer.from('not a background') })
  await expect(page.getByRole('alert').filter({ hasText: '请选择图片或视频' })).toBeVisible()
  await file.setInputFiles({ name: 'background.png', mimeType: 'image/png', buffer: onePixel })
  const layer = page.locator('.music-custom-background')
  await expect(layer.locator('img')).toHaveAttribute('src', /^blob:/)
  const scale = page.locator('[data-setting-name="放大倍数"]').getByRole('slider')
  const mask = page.locator('[data-setting-name="遮罩透明度"]').getByRole('slider')
  await scale.focus()
  await scale.press('ArrowRight')
  await mask.focus()
  await mask.press('ArrowRight')
  await expect(layer).toHaveCSS('--music-background-scale', '1.05')
  await expect(layer).toHaveCSS('--music-background-mask', '70%')
  await page.reload()
  await expect(layer.locator('img')).toHaveCount(1)
  await expect(color).toHaveValue('#336699')
  await expect(root).toHaveAttribute('data-theme-variant', 'tertiary')
  await expect(layer).toHaveCSS('--music-background-mask', '70%')

  await page.goto('/wyy/settings')
  await page.getByRole('button', { name: '重置设置', exact: true }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '重置设置', exact: true }).click()
  await expect(layer).toHaveCount(0)
  await expect(root).not.toHaveAttribute('data-theme-tint')
  await page.goto('/wyy/settings/appearance')
  await expect(page.getByRole('button', { name: '移除背景' })).toHaveCount(0)
})

test('QR confirmation loads the account nickname and avatar without signing in', async ({ page }) => {
  const imageUrl = 'https://p1.music.126.net/fixture.png'
  await page.route(imageUrl, (route) => route.fulfill({ contentType: 'image/png', body: onePixel }))
  await mountNeteaseFixture(page, ({ path }) => {
    if (path === '/xeapi/login/qrcode/unikey') return { code: 200, unikey: 'fixture-qr' }
    if (path === '/xeapi/login/qrcode/client/login') return { code: 802, nickname: '扫码测试账号', avatarUrl: imageUrl.replace('https:', 'http:') }
    return { code: 200 }
  })
  await page.goto('/wyy')
  await page.getByRole('button', { name: '登录', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: '登录网易云音乐' })
  await expect(dialog.getByRole('status')).toContainText('扫码成功，请在手机上确认')
  await expect(dialog.getByText('扫码测试账号', { exact: true })).toBeVisible()
  await expect(dialog.getByRole('img', { name: '扫码账号头像' })).toHaveAttribute('src', imageUrl)
})

test('about displays app version, browser runtime, credits and agreement', async ({ page }) => {
  await mountNeteaseFixture(page)
  await page.goto('/wyy/settings/about')
  await expect(page.getByRole('heading', { name: '版本与运行环境' })).toBeVisible()
  await expect(page.getByText(/版本 \d+\.\d+\.\d+ · Web/)).toBeVisible()
  await expect(page.getByText('浏览器', { exact: true })).toBeVisible()
  await expect(page.getByRole('link', { name: 'SPlayer-Server 贡献者' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '使用协议 v2.0' })).toBeVisible()
})

test('cover tint follows playback and uploaded video respects reduced motion', async ({ page }) => {
  const cover = 'https://p1.music.126.net/color-fixture.png'
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await mountNeteaseFixture(page)
  await page.route(cover, (route) => route.fulfill({
    contentType: 'image/png', body: onePixel, headers: { 'Access-Control-Allow-Origin': '*' },
  }))
  await page.addInitScript((artwork) => {
    if (localStorage.getItem('music.playback.v1')) return
    const track = { id: '123', title: '取色样例', artists: [], cover: artwork, duration: 120 }
    localStorage.setItem('music.playback.v1', JSON.stringify({ queue: [track], history: [], index: 0, position: 0 }))
  }, cover)
  await page.goto('/wyy/settings/appearance')
  await page.getByRole('button', { name: '动态取色', exact: true }).click()
  await expect(page.locator('html')).toHaveCSS('--music-theme-source', 'rgb(204 68 85)')
  const file = page.getByLabel('选择背景文件')
  await file.setInputFiles({ name: 'background.webm', mimeType: 'video/webm', buffer: tinyWebm })
  const video = page.locator('.music-custom-background video')
  await expect.poll(() => video.evaluate((node: HTMLVideoElement) => node.readyState)).toBeGreaterThanOrEqual(1)
  await expect(video).not.toHaveAttribute('autoplay')
  await expect(video).toHaveJSProperty('paused', true)
  await page.reload()
  await expect(video).toHaveAttribute('src', /^blob:/)
  await page.getByRole('button', { name: '移除背景', exact: true }).click()
  await expect(video).toHaveCount(0)
  await file.setInputFiles({ name: 'background.webm', mimeType: 'video/webm', buffer: tinyWebm })
  await expect(video).toHaveAttribute('src', /^blob:/)
  await page.goto('/wyy/settings')
  await page.getByRole('button', { name: '清除数据', exact: true }).click()
  await Promise.all([
    page.waitForEvent('framenavigated', { predicate: (frame) => frame === page.mainFrame() }),
    page.getByRole('alertdialog').getByRole('button', { name: '清除数据', exact: true }).click(),
  ])
  await expect(video).toHaveCount(0)
  await page.goto('/wyy/settings/appearance')
  await expect(page.getByLabel('选择背景文件')).toBeVisible()
  await expect(page.getByRole('button', { name: '移除背景', exact: true })).toHaveCount(0)
})

test('cover manager hides its page artwork without removing the resource link', async ({ page }) => {
  const cover = 'https://p1.music.126.net/home-cover.png'
  await page.route(cover, (route) => route.fulfill({ contentType: 'image/png', body: onePixel }))
  await mountNeteaseFixture(page, ({ path }) => path === '/xeapi/personalized/playlist'
    ? { code: 200, result: [{ id: 77, name: '封面检查样例', picUrl: cover }] }
    : { code: 200 })
  await page.goto('/wyy')
  const item = page.getByRole('link', { name: '封面检查样例', exact: true })
  await expect(item.locator('img')).toBeVisible()
  await page.goto('/wyy/settings/appearance')
  const toggle = page.getByRole('switch', { name: '为我推荐封面', exact: true })
  await toggle.click()
  await expect(toggle).not.toBeChecked()
  await page.goto('/wyy')
  await expect(item).toBeVisible()
  await expect(item.locator('img')).toHaveCount(0)
})

test('clear data deletes credentials, history and queue even when IndexedDB is blocked', async ({ page }) => {
  await mountNeteaseFixture(page)
  await page.addInitScript(() => {
    indexedDB.open = () => { throw new DOMException('Blocked for this browser', 'SecurityError') }
  })
  await page.route('**/settings-fixture-bootstrap', (route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>设置测试数据</title>' }))
  await page.goto('/settings-fixture-bootstrap')
  await page.evaluate(() => {
    const queueTrack = { id: '193', title: '待清理队列样例', artists: [], duration: 120 }
    const historyTrack = { id: '194', title: '待清理历史样例', artists: [], duration: 120 }
    localStorage.setItem('music.playback.v1', JSON.stringify({ queue: [queueTrack], history: [historyTrack], index: 0, position: 0 }))
  })
  await page.goto('/wyy/history')
  await expect(page.getByText('待清理历史样例', { exact: true })).toBeVisible()
  await page.goto('/wyy/settings')
  await expect(page.getByText('待清理队列样例', { exact: true })).toBeVisible()
  await page.evaluate(() => {
    localStorage.setItem('music.library.active', '"credential-fixture"')
    sessionStorage.setItem('fixture.result', 'session data')
  })
  await page.getByRole('button', { name: '清除数据', exact: true }).click()
  await Promise.all([
    page.waitForEvent('framenavigated', { predicate: (frame) => frame === page.mainFrame() }),
    page.getByRole('alertdialog').getByRole('button', { name: '清除数据', exact: true }).click(),
  ])
  await expect(page.getByText('部分数据未清除')).toBeVisible()
  await expect(page.getByText('无法清除背景文件。')).toBeVisible()
  await expect.poll(() => page.evaluate(() => [
    localStorage.getItem('music.library.active'), sessionStorage.getItem('fixture.result'),
  ])).toEqual([null, null])
  await expect.poll(() => page.evaluate(() => {
    const playback = JSON.parse(localStorage.getItem('music.playback.v1') ?? '{}')
    return [playback.queue?.length ?? 0, playback.history?.length ?? 0]
  })).toEqual([0, 0])
  await page.goto('/wyy/history')
  await expect(page.getByRole('heading', { name: '最近播放' })).toBeVisible()
  await expect(page.getByText('待清理历史样例', { exact: true })).toHaveCount(0)
})
