import { expect, test, type Page } from '@playwright/test'
import { createToneWav, toneDuration } from './audio-fixture'
import { mountNeteaseFixture } from './netease-fixture'

const id = 510
const title = '同步歌词验收'
const audioPath = '/fixtures/now-playing.wav'
const track = { id, name: title, ar: [{ id: 511, name: '验收歌手' }], dt: toneDuration * 1000 }

async function openLyricFixture(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => {
    localStorage.setItem('music.preferences', JSON.stringify({ disableAiAudio: true, accent: '#ffffff', playerFollowCoverColor: true, barLyricShow: true }))
    localStorage.setItem('music.lyrics', JSON.stringify({ traditional: 'traditional' }))
    const observedAudio: HTMLAudioElement[] = []
    Reflect.set(window, 'nowPlayingAudio', observedAudio)
    window.Audio = new Proxy(window.Audio, {
      construct(target, args) {
        const audio = Reflect.construct(target, args) as HTMLAudioElement
        observedAudio.push(audio)
        return audio
      },
    })
  })
  const wav = createToneWav()
  await page.route(`**${audioPath}`, (route) => {
    const requested = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range ?? '')
    if (!requested) return route.fulfill({ contentType: 'audio/wav', body: wav, headers: { 'accept-ranges': 'bytes' } })
    const start = Number(requested[1])
    const end = requested[2] ? Math.min(wav.length - 1, Number(requested[2])) : wav.length - 1
    return route.fulfill({
      status: 206, contentType: 'audio/wav', body: wav.subarray(start, end + 1),
      headers: { 'accept-ranges': 'bytes', 'content-range': `bytes ${start}-${end}/${wav.length}` },
    })
  })
  await page.route(`https://amlldb.bikonoo.com/ncm-lyrics/${id}.ttml`, (route) => route.fulfill({ status: 404 }))
  await mountNeteaseFixture(page, ({ path }) => {
    if (path === '/xeapi/cloudsearch/pc') return { code: 200, result: { songs: [track], songCount: 1 } }
    if (path === '/xeapi/song/enhance/player/url/v1') return { code: 200, data: [{ id, url: audioPath }] }
    if (path === '/xeapi/song/lyric/v1') return {
      code: 200,
      lrc: { lyric: '[00:00.00]第一句\n[00:08.00]第二句音乐' },
      tlyric: { lyric: '[00:00.00]First line\n[00:08.00]Second line' },
    }
    return { code: 200 }
  })

  await page.goto('/search/songs?keyword=同步歌词验收')
  await page.getByRole('button', { name: `播放 ${title}`, exact: true }).click()
  const bar = page.getByRole('contentinfo', { name: '播放器' })
  await expect(bar.getByRole('button', { name: '暂停' })).toBeVisible()
  await page.evaluate((url) => {
    const audio = Reflect.get(window, 'nowPlayingAudio') as HTMLAudioElement[]
    Reflect.set(window, 'activePlayerAudio', audio.find((element) => element.currentSrc.endsWith(url)))
  }, audioPath)
  await bar.getByRole('button', { name: '打开正在播放' }).click()

  const nowPlaying = page.getByRole('dialog', { name: '正在播放', exact: true })
  await expect(nowPlaying).toBeVisible()
  await expect.poll(() => page.evaluate(() => {
    const audio = Reflect.get(window, 'activePlayerAudio') as HTMLAudioElement | undefined
    return !!audio && !audio.paused && audio.currentTime > 0
  })).toBe(true)
  return { nowPlaying, bar }
}

test('mobile now playing opens the queue and seeks via converted and translated official lyrics after TTML fallback', async ({ page }) => {
  const { nowPlaying, bar } = await openLyricFixture(page)
  const dimensions = await nowPlaying.evaluate((element) => ({ width: element.clientWidth, scrollWidth: element.scrollWidth, height: element.clientHeight }))
  expect(dimensions.width).toBeGreaterThan(0)
  expect(dimensions.width).toBeLessThanOrEqual(390)
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.width)
  const mobilePages = nowPlaying.getByRole('group', { name: '正在播放内容' })
  await expect(mobilePages).toBeVisible()
  await mobilePages.getByRole('button', { name: '歌词' }).click()
  expect(await nowPlaying.evaluate((element) => ['--primary', '--primary-foreground'].map((name) => (element.querySelector('[style]') as HTMLElement | null)?.style.getPropertyValue(name) ?? ''))).toEqual(['', ''])
  const firstLine = nowPlaying.getByRole('button', { name: '第一句 First line' })
  const secondLine = nowPlaying.getByRole('button', { name: '第二句音樂 Second line' })
  await expect(firstLine).toHaveAttribute('aria-current', 'true')
  await expect(nowPlaying.getByRole('slider', { name: '播放进度' })).toBeVisible()
  await nowPlaying.getByRole('button', { name: '暂停' }).click()
  await secondLine.click()
  await expect(secondLine).toHaveAttribute('aria-current', 'true')
  await expect.poll(() => page.evaluate((url) => {
    const audio = Reflect.get(window, 'nowPlayingAudio') as HTMLAudioElement[]
    return audio.find((element) => element.currentSrc.endsWith(url))?.currentTime
  }, audioPath)).toBeCloseTo(8, 1)

  await nowPlaying.getByRole('link', { name: '播放队列', exact: true }).focus()
  await page.keyboard.press('l')
  await expect(page).toHaveURL('/queue')
  await expect(nowPlaying).toHaveCount(0)
  const queue = page.getByRole('main')
  await expect(queue.getByRole('button', { name: /同步歌词验收 验收歌手/ })).toHaveAttribute('aria-current', 'true')
  await expect(queue.getByText('1 首歌曲')).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL('/search/songs?keyword=同步歌词验收')
  await expect(nowPlaying).toHaveCount(0)
  await bar.getByRole('button', { name: '打开正在播放' }).click()

  await nowPlaying.getByRole('combobox', { name: '播放音质' }).click()
  await expect(page.getByRole('option', { name: '杜比全景声' })).toBeVisible()
  await expect(page.getByRole('option', { name: '超清母带' })).toHaveCount(0)
  await expect(page.getByRole('option', { name: '臻音全景声' })).toHaveCount(0)
  await page.keyboard.press('Escape')

  await nowPlaying.getByRole('button', { name: '更多播放选项' }).click()
  await page.getByRole('menuitem', { name: '播放设置', exact: true }).focus()
  await page.keyboard.press('p')
  await expect(nowPlaying).toBeVisible()
  await expect(page.getByRole('menu')).toBeVisible()
  await page.getByRole('menuitem', { name: '播放设置', exact: true }).click()
  const settings = page.getByRole('dialog', { name: '播放设置' })
  await settings.getByRole('combobox', { name: '播放速度' }).click()
  await page.getByRole('option', { name: '1.5×', exact: true }).click()
  await expect.poll(() => page.evaluate((url) => {
    const audio = Reflect.get(window, 'nowPlayingAudio') as HTMLAudioElement[]
    return audio.find((element) => element.currentSrc.endsWith(url))?.playbackRate
  }, audioPath)).toBe(1.5)
  await page.keyboard.press('Escape')
  await expect(settings).toHaveCount(0)
  await expect(nowPlaying).toBeVisible()
  await nowPlaying.getByRole('button', { name: '关闭正在播放' }).click()
  await expect(nowPlaying).toHaveCount(0)
  const trackInfo = bar.getByRole('button', { name: '打开正在播放' })
  await expect(trackInfo).toBeFocused()
  await expect(trackInfo.getByText('验收歌手', { exact: true })).toBeVisible()
  await expect(trackInfo.getByText(/第二句/)).toHaveCount(0)
  await expect(page).toHaveURL('/search/songs?keyword=同步歌词验收')
})


test('mobile lyric offsets use the configured step in both directions', async ({ page }) => {
  const { nowPlaying } = await openLyricFixture(page)
  await nowPlaying.getByRole('group', { name: '正在播放内容' }).getByRole('button', { name: '歌词' }).click()
  await expect(nowPlaying.getByRole('button', { name: '第一句 First line' })).toBeVisible()
  await nowPlaying.getByRole('button', { name: '更多播放选项' }).click()
  await page.getByRole('menuitem', { name: '歌词设置', exact: true }).click()
  const lyricSettings = page.getByRole('dialog', { name: '歌词设置' })
  await lyricSettings.getByRole('button', { name: '歌词来源和样式' }).click()
  const step = lyricSettings.getByRole('spinbutton', { name: '歌词时延调节步长 (ms)' })
  await step.fill('250')
  await step.press('Tab')
  await lyricSettings.getByRole('button', { name: '歌词提前 250 毫秒' }).click()
  await expect(lyricSettings.getByRole('button', { name: '重置歌词偏移，当前 250 毫秒' })).toBeVisible()
  await lyricSettings.getByRole('button', { name: '歌词延后 250 毫秒' }).click()
  await expect(lyricSettings.getByRole('button', { name: '重置歌词偏移，当前 0 毫秒' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(lyricSettings).toHaveCount(0)
})

test('fullscreen player preserves route, view identity, scroll and focus; direct legacy route returns home', async ({ page }) => {
  await mountNeteaseFixture(page, () => ({ code: 200 }))
  await page.addInitScript(() => {
    const history = Array.from({ length: 50 }, (_, index) => ({ id: String(index + 1), title: `保留滚动歌曲 ${index}`, artists: [{ name: '验收歌手' }] }))
    localStorage.setItem('music.playback.v1', JSON.stringify({ queue: [], history, index: -1, position: 0 }))
  })
  await page.goto('/history?source=return-test')
  const main = page.locator('#main-content')
  await expect(main.getByRole('listitem')).toHaveCount(50)
  await main.evaluate((element) => { Reflect.set(element, 'viewIdentity', 'preserved'); element.scrollTop = 320 })
  const scroll = await main.evaluate((element) => element.scrollTop)
  expect(scroll).toBeGreaterThan(0)
  const expand = page.getByRole('button', { name: '打开正在播放' })
  await expand.focus()
  await page.keyboard.press('p')
  const player = page.getByRole('dialog', { name: '正在播放', exact: true })
  await expect(player).toBeVisible()
  await expect(page).toHaveURL('/history?source=return-test')
  const dimensions = await player.boundingBox()
  const viewport = page.viewportSize()!
  expect(dimensions).toMatchObject({ x: 0, y: 0, width: viewport.width, height: viewport.height })
  await expect(page.getByRole('main')).toHaveCount(0)
  await page.keyboard.press('p')
  await expect(player).toHaveCount(0)
  await expect(expand).toBeFocused()
  expect(await main.evaluate((element) => Reflect.get(element, 'viewIdentity'))).toBe('preserved')
  expect(await main.evaluate((element) => element.scrollTop)).toBe(scroll)
  await expand.click()
  await expect(player).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(player).toHaveCount(0)
  await expect(expand).toBeFocused()
  await expect(page).toHaveURL('/history?source=return-test')
  await page.goto('/now-playing?from=//example.com')
  await expect(page).toHaveURL('/')
})
