import { expect, test, type Page, type Route } from '@playwright/test'
import { createToneWav, toneDuration } from './audio-fixture'
import { mountNeteaseFixture } from './netease-fixture'

const track = {
  id: 100,
  name: '浏览器验收音轨',
  ar: [{ id: 200, name: '验收歌手' }],
  al: { id: 300, name: '验收专辑' },
  dt: toneDuration * 1000,
}
const keyword = '验收音轨'
const audioPath = '/fixtures/playback.wav'
const wav = createToneWav()

type ObservedWindow = Window & {
  observedAudio?: HTMLAudioElement[]
  originalTrackAudio?: HTMLAudioElement
}

async function serveAudio(route: Route) {
  const range = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range ?? '')
  const headers = { 'content-type': 'audio/wav', 'accept-ranges': 'bytes' }
  if (!range) {
    await route.fulfill({ headers, body: wav })
    return
  }

  const start = Number(range[1])
  const end = range[2] ? Math.min(Number(range[2]), wav.length - 1) : wav.length - 1
  if (start > end) {
    await route.fulfill({ status: 416, headers: { 'content-range': `bytes */${wav.length}` } })
    return
  }
  await route.fulfill({
    status: 206,
    headers: { ...headers, 'content-range': `bytes ${start}-${end}/${wav.length}` },
    body: wav.subarray(start, end + 1),
  })
}

async function prepare(page: Page, song = track, respond?: Parameters<typeof mountNeteaseFixture>[1]) {
  await page.route(`**${audioPath}`, serveAudio)
  await mountNeteaseFixture(page, (request) => {
    const { path, data } = request
    if (path === '/xeapi/cloudsearch/pc' && data.s === keyword) {
      const result = Number(data.type) === 1
        ? { songs: [song], songCount: 1 }
        : { playlists: [], playlistCount: 0 }
      return { code: 200, result }
    }
    if (path === '/xeapi/song/enhance/player/url/v1' && data.ids === '[100]') {
      return { code: 200, data: [{ id: track.id, url: audioPath }] }
    }
    return respond?.(request) ?? { code: 200 }
  })
}

async function searchForTrack(page: Page, song = track) {
  const search = page.getByRole('combobox', { name: '搜索音乐' })
  await search.fill(keyword)
  await search.press('Enter')
  await expect(page).toHaveURL(/\/search\/songs\?keyword=/)
  await expect(page.getByRole('button', { name: `播放 ${song.name}`, exact: true })).toBeVisible()
}

function elapsedTime(page: Page, preserveIdentity = false) {
  return page.evaluate(({ source, preserveIdentity }) => {
    const observed = window as ObservedWindow
    const playing = observed.observedAudio?.find((audio) =>
      !audio.paused && audio.currentSrc.endsWith(source),
    )
    if (preserveIdentity && playing !== observed.originalTrackAudio) return 0
    observed.originalTrackAudio ??= playing
    return playing?.currentTime ?? 0
  }, { source: audioPath, preserveIdentity })
}

async function observeAudio(page: Page) {
  await page.addInitScript(() => {
    const audioElements: HTMLAudioElement[] = []
    const observed = window as ObservedWindow
    observed.observedAudio = audioElements
    window.Audio = new Proxy(window.Audio, {
      construct(target, args) {
        const audio = Reflect.construct(target, args) as HTMLAudioElement
        audioElements.push(audio)
        return audio
      },
    })
  })
}

test('plays a searched track and keeps the same audio running after navigation', async ({ page }) => {
  await prepare(page)
  await observeAudio(page)
  await page.goto('/wyy')
  await searchForTrack(page)

  const audioResponse = page.waitForResponse((response) => new URL(response.url()).pathname === audioPath)
  await page.getByRole('button', { name: `播放 ${track.name}`, exact: true }).click()
  expect((await audioResponse).ok()).toBeTruthy()
  const player = page.locator('footer[aria-label="播放器"]')
  await expect(player.getByRole('button', { name: '暂停', exact: true })).toBeVisible()
  await expect.poll(() => elapsedTime(page)).toBeGreaterThan(0.25)
  const beforeNavigation = await elapsedTime(page)

  await page.getByRole('link', { name: '歌单', exact: true }).click()
  await expect(page).toHaveURL(/\/search\/playlists\?keyword=/)
  await expect(page.getByRole('link', { name: '歌单', exact: true })).toHaveAttribute('aria-current', 'page')
  await expect(player.getByRole('button', { name: '暂停', exact: true })).toBeVisible()
  await expect.poll(() => elapsedTime(page, true)).toBeGreaterThan(beforeNavigation + 0.25)
})

for (const width of [390, 1440]) {
  test(`search, playback, add to playlist and queue share the same flow at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.addInitScript(() => localStorage.setItem('music.library.active', JSON.stringify({
      mode: 'cookie', profile: { id: '5', name: '验收账号' },
      cookie: 'MUSIC_U=playlist-ui-fixture;', refreshedAt: Date.now(),
    })))
    const additions: Record<string, string>[] = []
    await prepare(page, track, ({ path, data }) => {
      if (path.endsWith('/w/nuser/account/get')) return { code: 200, profile: { userId: 5, nickname: '验收账号' } }
      if (path.endsWith('/user/playlist')) return { code: 200, playlist: [{ id: 50, name: '验收歌单', creator: { userId: 5 } }] }
      if (path.endsWith('/playlist/manipulate/tracks')) additions.push(data)
      return { code: 200, ids: [] }
    })
    await observeAudio(page)
    await page.goto('/wyy')
    await searchForTrack(page)
    await page.getByRole('button', { name: `播放 ${track.name}`, exact: true }).click()
    await expect.poll(() => elapsedTime(page)).toBeGreaterThan(0.25)

    const songMenu = page.getByRole('button', { name: `${track.name} 的操作`, exact: true })
    await songMenu.click()
    await page.getByRole('menuitem', { name: '添加到歌单', exact: true }).click()
    const add = page.getByRole('dialog', { name: '添加到歌单', exact: true })
    await add.getByRole('button', { name: '添加到「验收歌单」' }).click()
    await expect(add).toBeHidden()
    await expect(songMenu).toBeFocused()
    expect(additions).toEqual([expect.objectContaining({ op: 'add', pid: '50', trackIds: JSON.stringify(['100']) })])

    const playerBar = page.getByRole('contentinfo', { name: '播放器' })
    const queueTrigger = playerBar.getByRole('link', { name: '播放队列' })
    const notice = page.locator('[data-slot="toast"][data-type="success"]').first()
    await expect(notice).toBeVisible()
    const playerTop = (await playerBar.boundingBox())!.y
    await expect.poll(async () => {
      const bounds = (await notice.boundingBox())!
      return bounds.y + bounds.height
    }, { timeout: 2000 }).toBeLessThanOrEqual(playerTop)
    const searchURL = page.url()
    const beforeQueue = await elapsedTime(page, true)
    await playerBar.getByRole('button', { name: '打开正在播放' }).click()
    const player = page.getByRole('dialog', { name: '正在播放', exact: true })
    await player.getByRole('link', { name: '播放队列', exact: true }).click()
    await expect(page).toHaveURL('/wyy/queue')
    await expect(player).toHaveCount(0)
    const queue = page.getByRole('main')
    await expect(queue.getByRole('heading', { name: '播放队列', exact: true })).toBeVisible()
    await expect(page.getByRole('dialog', { name: '播放队列', exact: true })).toHaveCount(0)
    await expect(queue.getByRole('button', { name: `${track.name} 验收歌手`, exact: true })).toBeVisible()
    await expect.poll(() => elapsedTime(page, true)).toBeGreaterThan(beforeQueue)
    await page.goBack()
    await expect(page).toHaveURL(searchURL)
    await expect(player).toHaveCount(0)
    await queueTrigger.focus()
    await page.keyboard.press('l')
    await expect(page).toHaveURL('/wyy/queue')
  })
}

test('distinguishes cancelling from clearing playback history', async ({ page }) => {
  await prepare(page)
  await page.goto('/wyy')
  await searchForTrack(page)
  await page.getByRole('button', { name: `播放 ${track.name}`, exact: true }).click()
  const bar = page.getByRole('contentinfo', { name: '播放器' })
  await expect(bar.getByRole('button', { name: '暂停', exact: true })).toBeVisible()
  const sourceURL = page.url()
  await bar.getByRole('link', { name: '播放队列' }).click()
  const queue = page.getByRole('main')
  await queue.getByRole('button', { name: `移除 ${track.name}` }).click()
  await expect(queue.getByText('队列为空')).toBeVisible()
  await page.goBack()
  await expect(page).toHaveURL(sourceURL)
  await page.getByRole('link', { name: '最近播放' }).click()

  const row = page.getByRole('main').getByRole('listitem').filter({ hasText: track.name })
  const clear = page.getByRole('button', { name: '清空历史' })
  const dialog = page.getByRole('alertdialog', { name: '清空播放历史？' })
  await expect(row).toBeVisible()
  await clear.click()
  await dialog.getByRole('button', { name: '取消' }).click()
  await expect(row).toBeVisible()
  await clear.click()
  await dialog.getByRole('button', { name: '清空', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByText('暂无播放记录')).toBeVisible()
})

async function seedAudioEngineTrack(page: Page, audioEngine = 'browser') {
  await page.addInitScript(({ title, url, duration, audioEngine }) => {
    localStorage.setItem('music.preferences', JSON.stringify({ audioEngine }))
    localStorage.setItem('music.playback.v1', JSON.stringify({
      queue: [{ id: '100', title, artists: [], url, duration }],
      history: [],
      index: 0,
    }))
  }, { title: track.name, url: audioPath, duration: toneDuration, audioEngine })
}

test('decodes audio with FFmpeg WASM and switches back at the same position', async ({ page }) => {
  await prepare(page)
  await observeAudio(page)
  await seedAudioEngineTrack(page)
  await page.goto('/wyy/settings/playback', { waitUntil: 'domcontentloaded' })
  const engine = page.getByRole('group', { name: '音频引擎', exact: true })
  await engine.getByRole('button', { name: 'FFmpeg (WASM)', exact: true }).click()
  await expect(engine.getByRole('button', { name: 'FFmpeg (WASM)', exact: true })).toHaveAttribute('aria-pressed', 'true')

  const player = page.getByRole('contentinfo', { name: '播放器' })
  const coreResponse = page.waitForResponse('**/ffmpeg/ffmpeg-core.wasm.gz')
  await player.getByRole('button', { name: '播放', exact: true }).click()
  expect((await coreResponse).ok()).toBeTruthy()
  const decodedAudio = () => page.evaluate(() => {
    const playing = (window as ObservedWindow).observedAudio?.find((audio) => !audio.paused && audio.currentSrc.startsWith('blob:'))
    return { source: playing?.currentSrc ?? '', time: playing?.currentTime ?? 0 }
  })
  await expect.poll(async () => (await decodedAudio()).time, { timeout: 15_000 }).toBeGreaterThan(0.25)
  const decoded = await decodedAudio()
  const header = await page.evaluate(async (url) => {
    const bytes = await fetch(url).then((response) => response.arrayBuffer())
    const view = new DataView(bytes)
    const format = view.getUint16(20, true)
    return {
      riff: view.getUint32(0),
      format: format === 0xfffe ? view.getUint32(44, true) : format,
      channels: view.getUint16(22, true),
      sampleRate: view.getUint32(24, true),
      bits: view.getUint16(34, true),
    }
  }, decoded.source)
  // IEEE Float WAV retains source precision through FFmpeg's output stage.
  expect(header).toEqual({ riff: 0x52494646, format: 3, channels: 2, sampleRate: 8000, bits: 32 })

  await engine.getByRole('button', { name: '浏览器', exact: true }).click()
  await expect.poll(() => elapsedTime(page)).toBeGreaterThan(decoded.time)
  await expect.poll(() => page.evaluate((url) => fetch(url).then(() => false, () => true), decoded.source)).toBe(true)
})

test('falls back to browser playback when an FFmpeg source cannot be fetched', async ({ page }) => {
  await prepare(page)
  await observeAudio(page)
  await page.route(`**${audioPath}`, (route) => route.request().resourceType() === 'fetch'
    ? route.fulfill({ status: 403 })
    : route.fallback())
  await seedAudioEngineTrack(page, 'ffmpeg')
  await page.goto('/wyy/settings/playback', { waitUntil: 'domcontentloaded' })
  const player = page.getByRole('contentinfo', { name: '播放器' })
  await player.getByRole('button', { name: '播放', exact: true }).click()
  await expect.poll(() => elapsedTime(page)).toBeGreaterThan(0.25)
  await expect(page.getByText(/已切换为浏览器引擎/)).toBeVisible()
})

test('shows the seek preview and accepts clicks above the visible track', async ({ page }) => {
  await prepare(page)
  await page.goto('/wyy')
  await searchForTrack(page)
  await page.getByRole('button', { name: `播放 ${track.name}`, exact: true }).click()

  const player = page.getByRole('contentinfo', { name: '播放器' })
  const slider = player.getByRole('slider', { name: '播放进度' })
  await expect(slider).toBeEnabled()
  const progress = player.getByRole('group', { name: '播放进度' })
  const control = progress.locator('[data-orientation=horizontal]').first()
  const bounds = await control.boundingBox()
  if (!bounds) throw new Error('The seek control has no visible bounding box')
  expect(bounds.height).toBeGreaterThanOrEqual(20)

  const x = bounds.x + bounds.width * 0.65
  const y = bounds.y + 2
  await page.mouse.move(x, y)
  await expect(page.getByRole('tooltip')).toHaveText(/^\d+:\d{2}$/)
  await page.mouse.click(x, y)
  await expect.poll(async () => Number(await slider.inputValue())).toBeGreaterThan(toneDuration * 0.6)
})

test('fits the search results and player into a mobile viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await prepare(page)
  await page.goto('/wyy')
  await searchForTrack(page)

  const player = page.locator('footer[aria-label="播放器"]')
  await expect(player).toBeVisible()
  const overflow = await page.evaluate(() =>
    document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow).toBeLessThanOrEqual(1)

  await player.getByRole('button', { name: '音量与音质' }).click()
  const sound = page.getByRole('dialog', { name: '音量与音质' })
  await expect(sound.getByRole('slider', { name: '音量' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(sound).toBeHidden()
  const bounds = await player.boundingBox()
  if (!bounds) throw new Error('The player has no visible bounding box')
  expect(bounds.x).toBeGreaterThanOrEqual(0)
  expect(bounds.y).toBeGreaterThanOrEqual(0)
  expect(bounds.x + bounds.width).toBeLessThanOrEqual(391)
  expect(bounds.y + bounds.height).toBeLessThanOrEqual(845)
})

test('legacy playback rows keep keyboard focus and instance identity when reordered', async ({ page }) => {
  await mountNeteaseFixture(page)
  await page.addInitScript(() => {
    const queue = ['第一首', '第二首', '第三首'].map((title, index) => ({ id: String(index + 1), title, artists: [{ name: '验收歌手' }] }))
    localStorage.setItem('music.playback.v1', JSON.stringify({ queue, history: queue, index: -1, position: 0 }))
  })
  await page.goto('/wyy/history')
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(3)
  await page.getByRole('contentinfo', { name: '播放器' }).getByRole('link', { name: '播放队列' }).click()
  const queue = page.getByRole('main')
  const up = queue.getByRole('button', { name: '上移 第二首' })
  const down = queue.getByRole('button', { name: '下移 第二首' })
  await down.evaluate((button) => Reflect.set(button, 'rowIdentityMarker', 'preserved'))
  await up.focus()
  await page.keyboard.press('Enter')
  await expect(queue.getByRole('listitem').first()).toContainText('第二首')
  await expect(down).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(queue.getByRole('listitem').nth(1)).toContainText('第二首')
  await expect(down).toBeFocused()
  expect(await down.evaluate((button) => Reflect.get(button, 'rowIdentityMarker'))).toBe('preserved')
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('music.playback.v1') ?? '{}'))
  expect(saved.queue.map((entry: { title: string }) => entry.title)).toEqual(['第一首', '第二首', '第三首'])
  expect(saved.history).toHaveLength(3)
})


test('the player heart fills on like and clears on unlike in the bottom bar', async ({ page }) => {
  let liked = false
  await page.addInitScript(() => {
    localStorage.setItem('music.library.active', JSON.stringify({
      mode: 'cookie', profile: { id: '5', name: '红心验收账号' },
      cookie: 'MUSIC_U=heart-ui-fixture;', refreshedAt: Date.now(),
    }))
    localStorage.setItem('music.playback.v1', JSON.stringify({
      queue: [{ id: '100', title: '红心验收歌曲', artists: [], source: 'netease' }], history: [], index: 0,
    }))
  })
  await mountNeteaseFixture(page, ({ path, data }) => {
    if (path.endsWith('/w/nuser/account/get')) return { code: 200, profile: { userId: 5, nickname: '红心验收账号' } }
    if (path === '/xeapi/song/like/get') return { code: 200, ids: liked ? [100] : [] }
    if (path === '/xeapi/radio/like') liked = data.like === 'true'
    return { code: 200 }
  })
  await page.goto('/wyy/history')
  await expect(page.getByRole('button', { name: '账号菜单' })).toBeVisible()
  const bar = page.getByRole('contentinfo', { name: '播放器' })
  const like = bar.getByRole('button', { name: '喜欢', exact: true })
  await expect(like.locator('svg')).toHaveCSS('fill', 'none')
  await like.click()
  const unlike = bar.getByRole('button', { name: '取消喜欢', exact: true })
  await expect(unlike).toHaveAttribute('aria-pressed', 'true')
  await expect(unlike.locator('svg')).not.toHaveCSS('fill', 'none')
  await unlike.click()
  await expect(like.locator('svg')).toHaveCSS('fill', 'none')
})

test('a playback error stays inside the bottom bar without covering page content', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 670 })
  await page.addInitScript(() => localStorage.setItem('music.playback.v1', JSON.stringify({
    queue: [{ id: 'error-track', title: '不可用音轨', artists: [], url: '/fixtures/unavailable-audio.wav' }], history: [], index: 0,
  })))
  await mountNeteaseFixture(page)
  await page.route('**/fixtures/unavailable-audio.wav', (route) => route.fulfill({ status: 404 }))
  await page.goto('/wyy/history')
  const bar = page.getByRole('contentinfo', { name: '播放器' })
  await bar.getByRole('button', { name: '播放', exact: true }).click()
  const error = bar.getByRole('alert')
  await expect(error).toBeVisible()
  const location = await error.evaluate((element) => ({
    errorTop: element.getBoundingClientRect().top,
    contentBottom: document.getElementById('main-content')!.getBoundingClientRect().bottom,
  }))
  expect(location.errorTop).toBeGreaterThanOrEqual(location.contentBottom - 1)
})

for (const width of [320, 1024, 1280]) {
  test(`player keeps transport, seek and sound settings usable without overflow at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 })
    await prepare(page)
    await page.goto('/wyy')
    await searchForTrack(page)
    await page.getByRole('button', { name: `播放 ${track.name}`, exact: true }).click()
    const bar = page.getByRole('contentinfo', { name: '播放器' })
    if (width === 320) await bar.getByRole('button', { name: '音量与音质' }).click()
    const sound = width === 320 ? page.getByRole('dialog', { name: '音量与音质' }) : bar
    await expect(sound.getByRole('slider', { name: '音量' })).toBeVisible()
    await expect(sound.getByRole('combobox', { name: '播放音质' })).toBeVisible()
    if (width === 320) await page.keyboard.press('Escape')
    await expect(bar.getByRole('slider', { name: '播放进度' })).toBeVisible()
    await expect(bar.getByRole('link', { name: '播放队列' })).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)
    await bar.getByRole('button', { name: '暂停', exact: true }).click()
    await expect(bar.getByRole('button', { name: '播放', exact: true })).toBeVisible()
    await expect(bar.getByRole('slider', { name: '播放进度' })).toBeEnabled()
    const play = await bar.getByRole('button', { name: '播放', exact: true }).boundingBox()
    const previous = await bar.getByRole('button', { name: '上一首', exact: true }).boundingBox()
    const next = await bar.getByRole('button', { name: '下一首', exact: true }).boundingBox()
    const seek = await bar.getByRole('group', { name: '播放进度' }).locator('[data-slot="slider-track"]').boundingBox()
    if (!play || !previous || !next || !seek) throw new Error('Playback controls must have visible bounds')
    expect(Math.abs(previous.y - next.y)).toBeLessThanOrEqual(2)
    expect(Math.abs(play.y + play.height / 2 - next.y - next.height / 2)).toBeLessThanOrEqual(2)
    expect(seek.width).toBeGreaterThanOrEqual(120)
    if (width === 1280) {
      expect(Math.abs(play.y + play.height / 2 - seek.y - seek.height / 2)).toBeLessThanOrEqual(2)
      expect(seek.x).toBeGreaterThanOrEqual(next.x + next.width)
      const barBounds = await bar.boundingBox()
      const transport = await bar.locator('[data-player-zone="transport"]').boundingBox()
      if (!barBounds || !transport) throw new Error('The player bar must have visible bounds')
      expect(Math.abs(transport.x + transport.width / 2 - barBounds.x - barBounds.width / 2)).toBeLessThanOrEqual(1)
    } else {
      expect(seek.y).toBeGreaterThanOrEqual(play.y + play.height)
    }
    await bar.getByRole('button', { name: '打开正在播放' }).focus()
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog', { name: '正在播放' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(bar.getByRole('button', { name: '打开正在播放' })).toBeFocused()
    await bar.getByRole('slider', { name: '播放进度' }).focus()
    const before = Number(await bar.getByRole('slider', { name: '播放进度' }).getAttribute('aria-valuenow'))
    await page.keyboard.press('ArrowRight')
    await expect.poll(async () => Number(await bar.getByRole('slider', { name: '播放进度' }).getAttribute('aria-valuenow'))).toBeGreaterThan(before)
    const controls = await bar.evaluate((element) => Array.from(element.querySelectorAll('button, [role="combobox"], [role="slider"], a')).map((control) => {
      const { left, right } = control.getBoundingClientRect()
      return { left, right }
    }))
    for (const bounds of controls) {
      expect(bounds.left).toBeGreaterThanOrEqual(0)
      expect(bounds.right).toBeLessThanOrEqual(width + 1)
    }
  })
}


for (const width of [320, 1440]) {
  test(`catalog song metadata matches the player while retaining source actions at ${width}px`, async ({ page }) => {
    const song = {
      ...track,
      name: '歌曲标题连续长文本'.repeat(12),
      ar: [{ id: 200, name: '歌手名称连续长文本'.repeat(10) }],
      al: { id: 300, name: '专辑名称连续长文本'.repeat(10) },
    }
    await page.setViewportSize({ width, height: 844 })
    await prepare(page, song)
    await page.goto('/wyy')
    await searchForTrack(page, song)
    const content = page.locator('#main-content')
    const play = content.getByRole('button', { name: `播放 ${song.name}`, exact: true })
    const metadata = play.locator("xpath=../..")
    const row = width === 320 ? content.getByRole('list', { name: '歌曲', exact: true }).getByRole('listitem')
      : content.getByRole('table', { name: '歌曲', exact: true }).getByRole('row').filter({ has: page.getByRole('button', { name: `播放 ${song.name}`, exact: true }) })
    await play.focus()
    await expect(play).toBeFocused()
    await page.keyboard.press('Enter')
    const bar = page.getByRole('contentinfo', { name: '播放器' })
    await expect(bar.getByRole('button', { name: '暂停', exact: true })).toBeVisible()
    const typography = (element: Element) => {
      const style = getComputedStyle(element)
      return { fontSize: style.fontSize, fontWeight: style.fontWeight, color: style.color, lineHeight: style.lineHeight }
    }
    expect(await play.evaluate(typography)).toEqual(await bar.getByText(song.name, { exact: true }).evaluate(typography))
    const artists = metadata.locator(':scope > :nth-child(2)')
    expect(await artists.evaluate(typography)).toEqual(await bar.getByText(song.ar[0].name, { exact: true }).evaluate(typography))
    expect(await metadata.evaluate((element) => getComputedStyle(element).display)).toBe('grid')
    expect((await play.boundingBox())!.height).toBeGreaterThanOrEqual(24)
    const artwork = play.locator(':scope > span').first()
    const cover = await artwork.boundingBox()
    const barCover = await bar.locator('[data-player-zone="track"] [data-slot="avatar"]').boundingBox()
    expect(cover?.width).toBe(width === 320 ? 36 : 40)
    expect(cover?.width).toBe(barCover?.width)
    expect(cover?.height).toBe(barCover?.height)
    expect(await artwork.evaluate((element) => getComputedStyle(element).borderRadius))
      .toBe(await bar.locator('[data-player-zone="track"] [data-slot="avatar"]').evaluate((element) => getComputedStyle(element).borderRadius))
    const ellipsis = (element: Element) => {
      const style = getComputedStyle(element)
      return { overflow: style.overflowX, textOverflow: style.textOverflow, whiteSpace: style.whiteSpace, clipped: element.scrollWidth > element.clientWidth }
    }
    const title = play.locator('span.truncate')
    expect(await title.evaluate(ellipsis)).toEqual(await bar.getByText(song.name, { exact: true }).evaluate(ellipsis))
    expect(await title.evaluate(ellipsis)).toMatchObject({ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', clipped: true })
    expect(await artists.evaluate(ellipsis)).toEqual(await bar.getByText(song.ar[0].name, { exact: true }).evaluate(ellipsis))
    await expect(row.getByRole('link', { name: song.ar[0].name, exact: true })).toHaveAttribute('href', '/wyy/artist/songs?id=200')
    await expect(row.getByRole('link', { name: song.al.name, exact: true })).toHaveAttribute('href', '/wyy/album?id=300')
    if (width === 1440) {
      for (const name of ['歌曲', '专辑', '时长', '操作']) await expect(content.getByRole('columnheader', { name, exact: true })).toBeVisible()
      await expect(row.getByRole('cell', { name: '0:20', exact: true })).toBeVisible()
    }
    await row.getByRole('button', { name: `${song.name} 的操作`, exact: true }).click()
    await expect(page.getByRole('menuitem', { name: '加入播放队列', exact: true })).toBeVisible()
    await expect(page.getByRole('menuitem', { name: '查看歌手', exact: true })).toBeVisible()
    await page.keyboard.press('Escape')
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)
  })
}
