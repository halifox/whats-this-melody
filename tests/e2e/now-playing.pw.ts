import { expect, test } from '@playwright/test'
import { createToneWav, toneDuration } from './audio-fixture'
import { mountNeteaseFixture } from './netease-fixture'

const id = 510
const title = '同步歌词验收'
const audioPath = '/fixtures/now-playing.wav'
const track = { id, name: title, ar: [{ id: 511, name: '验收歌手' }], dt: toneDuration * 1000 }

test('mobile now playing opens the queue and seeks via converted and translated official lyrics after TTML fallback', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => {
    localStorage.setItem('music.preferences', JSON.stringify({ disableAiAudio: true, accent: '#ffffff', playerFollowCoverColor: true }))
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
  await bar.getByRole('button', { name: '打开正在播放' }).click()

  const nowPlaying = page.getByRole('dialog', { name: '正在播放' })
  await expect(nowPlaying).toBeVisible()
  const dimensions = await nowPlaying.evaluate((element) => ({ width: element.clientWidth, scrollWidth: element.scrollWidth, height: element.clientHeight }))
  expect(dimensions.width).toBe(390)
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.width)
  expect(dimensions.height).toBe(844)
  await expect(nowPlaying.getByRole('tablist', { name: '正在播放内容' })).toBeVisible()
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

  await nowPlaying.getByRole('button', { name: '播放队列' }).click()
  const queue = page.getByRole('dialog', { name: '播放队列' })
  await expect(queue.getByRole('button', { name: /同步歌词验收 验收歌手/ })).toHaveAttribute('aria-current', 'true')
  await expect(queue.getByText('1 首歌曲')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(queue).toHaveCount(0)
  await expect(nowPlaying).toBeVisible()
  await expect(nowPlaying.getByRole('button', { name: '播放队列' })).toBeFocused()

  await nowPlaying.getByRole('combobox', { name: '播放音质' }).click()
  await expect(page.getByRole('option', { name: '杜比全景声' })).toBeVisible()
  await expect(page.getByRole('option', { name: '超清母带' })).toHaveCount(0)
  await expect(page.getByRole('option', { name: '臻音全景声' })).toHaveCount(0)
  await page.keyboard.press('Escape')

  await nowPlaying.getByRole('button', { name: '播放设置' }).click()
  const settings = page.getByRole('dialog', { name: '播放设置' })
  await settings.getByRole('combobox', { name: '播放速度' }).click()
  await page.getByRole('option', { name: '1.5×', exact: true }).click()
  await expect.poll(() => page.evaluate((url) => {
    const audio = Reflect.get(window, 'nowPlayingAudio') as HTMLAudioElement[]
    return audio.find((element) => element.currentSrc.endsWith(url))?.playbackRate
  }, audioPath)).toBe(1.5)
})
