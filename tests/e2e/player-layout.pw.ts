import { expect, test, type Locator, type Page } from '@playwright/test'
import { createToneWav } from './audio-fixture'
import { mountNeteaseFixture } from './netease-fixture'

const trackId = '612'
const trackTitle = '布局验收歌曲'
const audioPath = '/fixtures/player-layout.wav'

async function preparePlayer(page: Page, options: { appearance?: Record<string, string | boolean>; hasLyrics?: boolean; animated?: boolean; frequency?: number; sourceURL?: string; allowOrigin?: string; onAudioRequest?: (headers: Record<string, string>) => void } = {}) {
  const lyrics = Array.from({ length: 28 }, (_, index) => `[00:${String(index).padStart(2, '0')}.00]第 ${index + 1} 行歌词`).join('\n')
  await page.addInitScript(({ trackId, trackTitle, audioPath, appearance, animated }) => {
    const track = { id: trackId, title: trackTitle, source: 'netease', url: audioPath, artists: [{ name: '验收歌手' }] }
    localStorage.setItem('music.preferences', JSON.stringify({ playerBackgroundType: animated ? 'animation' : 'none' }))
    localStorage.setItem('music.lyrics', JSON.stringify({ layout: 'standard', onlineTTML: false }))
    localStorage.setItem('music.player-appearance', JSON.stringify(appearance ?? {}))
    localStorage.setItem('music.playback.v1', JSON.stringify({ queue: [track], history: [], index: 0, position: 0 }))
  }, { trackId, trackTitle, audioPath: options.sourceURL ?? audioPath, appearance: options.appearance, animated: options.animated })
  await mountNeteaseFixture(page, ({ path }) => {
    if (path === '/xeapi/song/lyric/v1') return { code: 200, lrc: { lyric: options.hasLyrics === false ? '' : lyrics } }
    if (path === '/xeapi/v2/resource/comments') return { code: 200, data: { totalCount: 17, comments: [], hasMore: false } }
    return { code: 200 }
  })
  const wav = createToneWav(options.frequency)
  const mediaHeaders: Record<string, string> = { 'accept-ranges': 'bytes' }
  if (options.allowOrigin) mediaHeaders['access-control-allow-origin'] = options.allowOrigin
  await page.route(options.sourceURL ?? `**${audioPath}`, async (route) => {
    if (options.onAudioRequest) options.onAudioRequest(await route.request().allHeaders())
    const range = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range ?? '')
    if (!range) return route.fulfill({ contentType: 'audio/wav', body: wav, headers: mediaHeaders })
    const start = Number(range[1])
    const end = range[2] ? Math.min(wav.length - 1, Number(range[2])) : wav.length - 1
    return route.fulfill({
      status: 206, contentType: 'audio/wav', body: wav.subarray(start, end + 1),
      headers: { ...mediaHeaders, 'content-range': `bytes ${start}-${end}/${wav.length}` },
    })
  })
  await page.route('https://amlldb.bikonoo.com/**', (route) => route.fulfill({ status: 404 }))
  await page.goto('/history?from=player-layout')
  await page.getByRole('button', { name: '打开正在播放' }).click()
  const player = page.getByRole('dialog', { name: '正在播放', exact: true })
  await expect(player).toBeVisible()
  return player
}

test.describe('mobile fullscreen player', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

  test('horizontal touch gestures switch pages, vertical lyrics scroll and controls remain available', async ({ page }) => {
    const player = await preparePlayer(page)
    await expect(player.getByRole('heading', { name: trackTitle })).toBeVisible()
    const client = await page.context().newCDPSession(page)
    async function swipe(from: { x: number; y: number }, to: { x: number; y: number }) {
      await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] })
      for (let step = 1; step <= 12; step++) {
        const point = { x: from.x + (to.x - from.x) * step / 12, y: from.y + (to.y - from.y) * step / 12 }
        await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [point] })
      }
      await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }
    const song = await player.getByRole('heading', { name: trackTitle }).boundingBox()
    if (!song) throw new Error('Track heading must be visible before the gesture')
    await swipe({ x: 298, y: song.y + 6 }, { x: 64, y: song.y + 6 })
    const lyrics = player.getByLabel('同步歌词', { exact: true })
    await expect(lyrics).toBeVisible()
    await expect(player.getByRole('heading', { name: trackTitle })).toHaveCount(0)
    const bounds = await lyrics.boundingBox()
    if (!bounds) throw new Error('Lyrics must have a viewport before scrolling')
    const x = bounds.x + bounds.width / 2
    await swipe({ x, y: bounds.y + bounds.height - 32 }, { x, y: bounds.y + 36 })
    await expect.poll(() => lyrics.evaluate((element) => element.scrollTop)).toBeGreaterThan(100)
    await expect(player.getByRole('heading', { name: trackTitle })).toHaveCount(0)
    await swipe({ x: 65, y: bounds.y + 50 }, { x: 308, y: bounds.y + 50 })
    await expect(player.getByRole('heading', { name: trackTitle })).toBeVisible()
    const manual = player.getByRole('group', { name: '正在播放内容' })
    await manual.getByRole('button', { name: '歌词' }).click()
    await expect(lyrics).toBeVisible()
    await expect(player.getByRole('slider', { name: '播放进度' })).toBeVisible()
    await client.detach()
  })
})

for (const mode of ['left', 'right', 'fullscreen'] as const) {
  test(`desktop comments use ${mode} layout`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    const player = await preparePlayer(page, { appearance: { commentDisplayMode: mode, showCommentCount: true } })
    await expect(player.getByRole('region', { name: '歌词', exact: true }).getByRole('button').first()).toBeVisible()
    await player.getByRole('button', { name: '评论 (17)', exact: true }).click()
    const comments = player.getByRole('region', { name: '歌曲评论' })
    await expect(comments).toHaveAttribute('data-comment-layout', mode)
    await expect(player.getByRole('region', { name: '歌词', exact: true })).toHaveCount(mode === 'left' ? 1 : 0)
    await expect(player.getByRole('heading', { name: trackTitle })).toHaveCount(mode === 'right' ? 1 : 0)
    await expect(player.getByRole('slider', { name: '播放进度' })).toBeVisible()
    await player.getByRole('button', { name: '关闭评论 (17)', exact: true }).click()
    await expect(comments).toHaveCount(0)
    await expect(player.getByRole('heading', { name: trackTitle })).toBeVisible()
  })
}

test('half-width comments fall back to a full-width panel when a track has no lyrics', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const player = await preparePlayer(page, { appearance: { commentDisplayMode: 'right' }, hasLyrics: false })
  await expect(player.getByText('暂无歌词')).toBeVisible()
  await player.getByRole('button', { name: '评论', exact: true }).click()
  await expect(player.getByRole('region', { name: '歌曲评论' })).toHaveAttribute('data-comment-layout', 'fullscreen')
})

test('fullscreen controls hide on idle and return for keyboard interaction, with individual visibility preferences', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const player = await preparePlayer(page, { appearance: {
    openAnimation: 'flow', showLike: false, showAddToPlaylist: false, showDownload: false, showComments: false, showPlaybackSettings: false, showCopyLyrics: false, showLyricOffset: false,
  } })
  await expect(player).toHaveAttribute('data-player-animation', 'flow')
  await expect(player.getByRole('button', { name: '喜欢', exact: true })).toHaveCount(0)
  await expect(player.getByRole('button', { name: '下载', exact: true })).toHaveCount(0)
  await expect(player.getByRole('button', { name: '评论', exact: true })).toHaveCount(0)
  await player.getByRole('button', { name: '歌曲操作', exact: true }).click()
  await expect(page.getByRole('menuitem', { name: '添加到歌单', exact: true })).toHaveCount(0)
  const cloudImport = page.getByRole('menuitem', { name: '导入云盘', exact: true })
  await expect(cloudImport).toBeVisible()
  await cloudImport.focus()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(player).toBeVisible()
  await player.getByRole('region', { name: '歌词', exact: true }).getByRole('button').first().focus()
  await page.mouse.move(620, 440)
  const header = player.locator('header[data-player-controls]')
  await expect(header).toHaveCSS('opacity', '0')
  const menu = player.getByRole('button', { name: '更多播放选项' })
  await menu.focus()
  await expect(menu).toBeFocused()
  await expect(header).toHaveCSS('opacity', '1')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menuitem', { name: '播放设置' })).toHaveCount(0)
  await page.getByRole('menuitem', { name: '歌词设置' }).click()
  const settings = page.getByRole('dialog', { name: '歌词设置' })
  await expect(settings.getByRole('button', { name: '复制歌词' })).toHaveCount(0)
  await expect(settings.getByText('本首歌词偏移')).toHaveCount(0)
  await expect(settings.getByRole('button', { name: 'LRC' })).toBeVisible()
})

async function observeBackdrop(page: Page) {
  await page.addInitScript(() => {
    const gradient = CanvasRenderingContext2D.prototype.createRadialGradient
    CanvasRenderingContext2D.prototype.createRadialGradient = function (x0, y0, r0, x1, y1, radius) {
      const maxSize = Math.max(this.canvas.width, this.canvas.height)
      if (maxSize > 10) {
        const sample = Reflect.get(window, 'backdropSample') as { radius: number; draws: number } | undefined
        Reflect.set(window, 'backdropSample', { radius: radius / maxSize, draws: (sample?.draws ?? 0) + 1 })
      }
      return gradient.call(this, x0, y0, r0, x1, y1, radius)
    }
  })
  return () => page.evaluate(() => Reflect.get(window, 'backdropSample') as { radius: number; draws: number } | undefined)
}

for (const pauseWithTrack of [true, false]) {
  test(`animated backdrop uses bass from playing audio and ${pauseWithTrack ? 'freezes' : 'keeps flowing'} after pause`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    const getSample = await observeBackdrop(page)
    const player = await preparePlayer(page, { animated: true, frequency: 80, appearance: { pauseWithTrack, backgroundBeat: true } })
    await expect.poll(async () => (await getSample())?.radius).toBeCloseTo(0.62, 2)
    await player.getByRole('button', { name: '播放', exact: true }).click()
    await expect.poll(async () => (await getSample())?.radius ?? 0).toBeGreaterThan(0.65)
    await player.getByRole('button', { name: '暂停', exact: true }).click()
    await expect.poll(async () => (await getSample())?.radius).toBeCloseTo(0.62, 2)
    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
    const draws = (await getSample())!.draws
    if (pauseWithTrack) {
      await page.waitForTimeout(250)
      expect((await getSample())?.draws).toBe(draws)
    } else {
      await expect.poll(async () => (await getSample())?.draws ?? 0).toBeGreaterThan(draws + 3)
    }
  })
}

async function enableBackgroundPulse(page: Page, player: Locator) {
  await player.getByRole('button', { name: '关闭正在播放' }).click()
  await page.getByRole('link', { name: '设置', exact: true }).click()
  await page.getByRole('navigation', { name: '设置分类' }).getByRole('link', { name: '外观', exact: true }).click()
  const beat = page.getByRole('switch', { name: '背景跳动效果' })
  await expect(beat).not.toBeChecked()
  await beat.click()
  await expect(beat).toBeChecked()
  await page.getByRole('button', { name: '打开正在播放' }).click()
}

test('enabling background pulse during playback keeps the current track and position', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const getSample = await observeBackdrop(page)
  const player = await preparePlayer(page, { animated: true, frequency: 80 })
  const position = player.getByRole('slider', { name: '播放进度' })
  await player.getByRole('button', { name: '播放', exact: true }).click()
  await expect.poll(async () => Number(await position.getAttribute('aria-valuenow'))).toBeGreaterThan(1)
  await expect.poll(async () => (await getSample())?.radius).toBeCloseTo(0.62, 2)
  const previousPosition = Number(await position.getAttribute('aria-valuenow'))

  await enableBackgroundPulse(page, player)
  await expect(player.getByRole('heading', { name: trackTitle })).toBeVisible()
  await expect(player.getByRole('button', { name: '暂停', exact: true })).toBeVisible()
  await expect.poll(async () => Number(await position.getAttribute('aria-valuenow'))).toBeGreaterThan(previousPosition - 0.25)
  await expect.poll(async () => (await getSample())?.radius ?? 0).toBeGreaterThan(0.65)
})

test('cross-origin audio without CORS keeps playing normally with background pulse enabled', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const getSample = await observeBackdrop(page)
  const audioRequests: string[] = []
  const player = await preparePlayer(page, {
    animated: true, frequency: 80, sourceURL: 'https://player-audio.test/tone.wav',
    // Playwright otherwise adds a matching origin allowance when fulfilling cross-origin requests.
    allowOrigin: 'https://unrelated-origin.test',
    onAudioRequest: (headers) => audioRequests.push(headers.origin ? 'cors' : 'native'),
  })
  const position = player.getByRole('slider', { name: '播放进度' })
  await player.getByRole('button', { name: '播放', exact: true }).click()
  await expect.poll(async () => Number(await position.getAttribute('aria-valuenow'))).toBeGreaterThan(1)
  const previousPosition = Number(await position.getAttribute('aria-valuenow'))
  await enableBackgroundPulse(page, player)
  await expect(player.getByRole('heading', { name: trackTitle })).toBeVisible()
  await expect(player.getByRole('button', { name: '暂停', exact: true })).toBeVisible()
  await expect.poll(async () => Number(await position.getAttribute('aria-valuenow'))).toBeGreaterThan(previousPosition + 0.5)
  await expect.poll(async () => (await getSample())?.radius).toBeCloseTo(0.62, 2)
  expect(audioRequests).toContain('cors')
  expect(audioRequests.lastIndexOf('native')).toBeGreaterThan(audioRequests.indexOf('cors'))
})

test('native fullscreen keeps queue portals usable and exits when collapsing the player', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  const player = await preparePlayer(page)
  await player.getByRole('button', { name: '更多播放选项' }).click()
  await page.getByRole('menuitem', { name: '全屏', exact: true }).click()
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true)
  await player.getByRole('button', { name: '播放队列', exact: true }).click()
  const queue = page.getByRole('dialog', { name: '播放队列' })
  await expect(queue.getByRole('button', { name: `${trackTitle} 验收歌手`, exact: true })).toBeVisible()
  await queue.getByRole('button', { name: '关闭播放队列' }).click()
  await player.getByRole('button', { name: '关闭正在播放' }).click()
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(false)
  await expect(page).toHaveURL('/history?from=player-layout')
})
