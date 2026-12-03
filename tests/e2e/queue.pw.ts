import { expect, test, type Page } from '@playwright/test'
import { mountNeteaseFixture } from './netease-fixture'
import { createToneWav, toneDuration } from './audio-fixture'

test.beforeEach(async ({ page }) => {
  await mountNeteaseFixture(page)
})

for (const width of [320, 1440]) {
  test(`queue is a regular page with persistent player and duplicate-aware actions at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 })
    await page.addInitScript(() => {
      const repeated = { id: '1', title: '重复歌曲', artists: [{ name: '测试歌手' }] }
      const current = { id: '2', title: '当前歌曲', artists: [{ name: '测试歌手' }] }
      localStorage.setItem('music.playback.v1', JSON.stringify({ queue: [repeated, current, repeated], history: [], index: 1, position: 0 }))
    })
    await page.goto('/queue')
    const main = page.locator('#main-content')
    await expect(main.getByRole('heading', { name: '播放队列', exact: true })).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await expect(page.getByRole('contentinfo', { name: '播放器' })).toBeInViewport()
    const rows = main.getByRole('listitem')
    await expect(rows).toHaveCount(3)
    await expect(main.getByRole('button', { name: '当前歌曲 测试歌手' })).toHaveAttribute('aria-current', 'true')
    const currentRow = rows.nth(1)
    const bar = page.getByRole('contentinfo', { name: '播放器' })
    const rowArtwork = await currentRow.locator('[data-slot="avatar"]').boundingBox()
    const barArtwork = await bar.locator('[data-player-zone="track"] [data-slot="avatar"]').boundingBox()
    expect(rowArtwork?.width).toBe(barArtwork?.width)
    expect(rowArtwork?.height).toBe(barArtwork?.height)
    const typography = (element: Element) => {
      const style = getComputedStyle(element)
      return { fontSize: style.fontSize, fontWeight: style.fontWeight, color: style.color }
    }
    const rowText = currentRow.getByRole('button', { name: '当前歌曲 测试歌手', exact: true }).locator('span')
    expect(await rowText.nth(0).evaluate(typography)).toEqual(await bar.getByText('当前歌曲', { exact: true }).evaluate(typography))
    expect(await rowText.nth(1).evaluate(typography)).toEqual(await bar.getByText('测试歌手', { exact: true }).evaluate(typography))
    const metrics = await main.evaluate((element) => ({ width: element.clientWidth, scroll: element.scrollWidth }))
    expect(metrics.scroll).toBeLessThanOrEqual(metrics.width)

    await rows.first().getByRole('button', { name: '移除 重复歌曲', exact: true }).click()
    await expect(rows).toHaveCount(2)
    await expect(rows.first().getByRole('button', { name: '当前歌曲 测试歌手' })).toHaveAttribute('aria-current', 'true')
    await main.getByRole('button', { name: '移除 重复歌曲', exact: true }).click()
    await expect(rows).toHaveCount(1)
    await expect(main.getByRole('button', { name: '当前歌曲 测试歌手' })).toHaveAttribute('aria-current', 'true')
    await main.getByRole('button', { name: '清空队列', exact: true }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: '确认清空' }).click()
    await expect(main.getByText('队列为空', { exact: true })).toBeVisible()
    await expect(main.getByRole('button', { name: '清空队列', exact: true })).toBeDisabled()
    await expect(page.getByRole('contentinfo', { name: '播放器' })).toBeInViewport()
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('music.playback.v1') ?? '{}').queue)).toEqual([])
  })
}


async function prepareDragQueue(page: Page) {
  await page.route('**/fixtures/queue-drag.wav', (route) => route.fulfill({ contentType: 'audio/wav', body: createToneWav() }))
  await page.addInitScript((duration) => {
    const repeated = { id: '1', title: '重复歌曲', artists: [{ name: '测试歌手' }], url: '/fixtures/queue-drag.wav', duration }
    const current = { id: '2', title: '当前歌曲', artists: [{ name: '测试歌手' }], url: '/fixtures/queue-drag.wav', duration }
    localStorage.setItem('music.playback.v1', JSON.stringify({ queue: [repeated, current, repeated], history: [], index: 1, position: 0 }))
    const audioElements: HTMLAudioElement[] = []
    Reflect.set(window, 'queueAudioElements', audioElements)
    window.Audio = new Proxy(window.Audio, {
      construct(target, args) {
        const audio = Reflect.construct(target, args) as HTMLAudioElement
        audioElements.push(audio)
        return audio
      },
    })
  }, toneDuration)
  await page.goto('/queue')
  await expect(page.locator('#main-content [data-queue-row]')).toHaveCount(3)
  await page.getByRole('contentinfo', { name: '播放器' }).getByRole('button', { name: '播放', exact: true }).click()
  await expect.poll(() => page.evaluate(() => {
    const audios = Reflect.get(window, 'queueAudioElements') as HTMLAudioElement[]
    return audios.some((audio) => !audio.paused && audio.currentTime > 0.2)
  })).toBe(true)
  await page.evaluate(() => {
    const audios = Reflect.get(window, 'queueAudioElements') as HTMLAudioElement[]
    const current = audios.find((audio) => !audio.paused)!
    Reflect.set(window, 'queueOriginalAudio', current)
    Reflect.set(window, 'queueStartTime', current.currentTime)
    Reflect.set(window, 'queueInterruptions', 0)
    const interrupted = () => Reflect.set(window, 'queueInterruptions', Number(Reflect.get(window, 'queueInterruptions')) + 1)
    current.addEventListener('pause', interrupted)
    current.addEventListener('emptied', interrupted)
  })
}

async function expectUninterruptedQueueAudio(page: Page, expectedIndex: number) {
  const current = page.locator('#main-content [data-queue-row]').nth(expectedIndex)
  await expect(current.getByRole('button', { name: '当前歌曲 测试歌手', exact: true })).toHaveAttribute('aria-current', 'true')
  await expect.poll(() => page.evaluate(() => {
    const original = Reflect.get(window, 'queueOriginalAudio') as HTMLAudioElement
    const audios = Reflect.get(window, 'queueAudioElements') as HTMLAudioElement[]
    return original === audios.find((audio) => !audio.paused) && original.currentTime > Number(Reflect.get(window, 'queueStartTime')) && Reflect.get(window, 'queueInterruptions') === 0
  })).toBe(true)
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('music.playback.v1') ?? '{}'))
  expect(saved.index).toBe(expectedIndex)
  expect(saved.queue.map((track: { title: string }) => track.title)).toEqual(expectedIndex === 0
    ? ['当前歌曲', '重复歌曲', '重复歌曲'] : ['重复歌曲', '当前歌曲', '重复歌曲'])
}

test('mouse handle drag preserves duplicate row identity, active audio and keyboard move controls', async ({ page }) => {
  await prepareDragQueue(page)
  const rows = page.locator('#main-content [data-queue-row]')
  const handle = rows.first().getByRole('button', { name: '拖动 重复歌曲', exact: true })
  await handle.evaluate((element) => Reflect.set(element, 'duplicateIdentity', 'first-instance'))
  const from = await handle.boundingBox()
  const target = await rows.last().boundingBox()
  if (!from || !target) throw new Error('Queue drag handle and target must be visible')
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(from.x + from.width / 2, target.y + target.height / 2, { steps: 12 })
  await expect(rows.first()).toHaveAttribute('data-queue-dragging', 'true')
  await page.mouse.up()
  await expect(rows.first()).toContainText('当前歌曲')
  expect(await rows.last().getByRole('button', { name: '拖动 重复歌曲', exact: true }).evaluate((element) => Reflect.get(element, 'duplicateIdentity'))).toBe('first-instance')
  await expectUninterruptedQueueAudio(page, 0)

  const currentHandle = rows.first().getByRole('button', { name: '拖动 当前歌曲', exact: true })
  const cancelFrom = await currentHandle.boundingBox()
  const cancelTarget = await rows.last().boundingBox()
  if (!cancelFrom || !cancelTarget) throw new Error('Cancellation gesture needs visible rows')
  await page.mouse.move(cancelFrom.x + cancelFrom.width / 2, cancelFrom.y + cancelFrom.height / 2)
  await page.mouse.down()
  await page.mouse.move(cancelFrom.x + cancelFrom.width / 2, cancelTarget.y + cancelTarget.height / 2, { steps: 12 })
  await expect(rows.first()).toHaveAttribute('data-queue-dragging', 'true')
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(page.locator('#main-content').getByRole('status')).toHaveText('已取消排序')
  await expect(rows.first()).toHaveAttribute('data-queue-dragging', 'false')
  await expectUninterruptedQueueAudio(page, 0)

  const down = page.locator('#main-content').getByRole('button', { name: '下移 当前歌曲', exact: true })
  await down.focus()
  await page.keyboard.press('Enter')
  await expect(rows.nth(1)).toContainText('当前歌曲')
  await expect(down).toBeFocused()
  await expectUninterruptedQueueAudio(page, 1)
  const up = page.locator('#main-content').getByRole('button', { name: '上移 当前歌曲', exact: true })
  await up.focus()
  await page.keyboard.press('Enter')
  await expect(rows.first()).toContainText('当前歌曲')
  await expect(down).toBeFocused()
  await expectUninterruptedQueueAudio(page, 0)
})

test.describe('touch queue dragging', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

  test('trusted touch gesture reorders the current track without restarting audio', async ({ page }) => {
    await prepareDragQueue(page)
    const rows = page.locator('#main-content [data-queue-row]')
    const handle = rows.nth(1).getByRole('button', { name: '拖动 当前歌曲', exact: true })
    const from = await handle.boundingBox()
    const target = await rows.first().boundingBox()
    if (!from || !target) throw new Error('Touch drag handle and target must be visible')
    const client = await page.context().newCDPSession(page)
    const x = from.x + from.width / 2
    const startY = from.y + from.height / 2
    const endY = target.y + target.height / 2
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: startY }] })
    for (let step = 1; step <= 12; step++) {
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: startY + (endY - startY) * step / 12 }] })
    }
    await expect(rows.nth(1)).toHaveAttribute('data-queue-dragging', 'true')
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await client.detach()
    await expect(rows.first()).toContainText('当前歌曲')
    await expectUninterruptedQueueAudio(page, 0)
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1)
  })
})

test('dragging toward the scroll edge reaches queue rows beyond the initial viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 })
  await page.addInitScript(() => {
    const queue = Array.from({ length: 30 }, (_, index) => ({ id: String(index), title: `长队列歌曲 ${index}`, artists: [{ name: '测试歌手' }] }))
    localStorage.setItem('music.playback.v1', JSON.stringify({ queue, history: [], index: 0, position: 0 }))
  })
  await page.goto('/queue')
  const content = page.locator('#main-content')
  const rows = content.locator('[data-queue-row]')
  await expect(rows).toHaveCount(30)
  const source = rows.first().getByRole('button', { name: '拖动 长队列歌曲 0', exact: true })
  const handle = await source.boundingBox()
  const viewport = await content.boundingBox()
  if (!handle || !viewport) throw new Error('Scrollable queue and drag handle must be visible')
  await page.mouse.move(handle.x + handle.width / 2, handle.y + handle.height / 2)
  await page.mouse.down()
  await page.mouse.move(handle.x + handle.width / 2, viewport.y + viewport.height - 8, { steps: 12 })
  await expect(rows.first()).toHaveAttribute('data-queue-dragging', 'true')
  await expect.poll(() => content.evaluate((element) => element.scrollTop)).toBeGreaterThan(120)
  await page.mouse.up()
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('music.playback.v1') ?? '{}').index)).toBeGreaterThan(0)
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('music.playback.v1') ?? '{}'))
  expect(saved.queue[saved.index].title).toBe('长队列歌曲 0')
  await expect(content.getByRole('button', { name: '长队列歌曲 0 测试歌手', exact: true })).toHaveAttribute('aria-current', 'true')
})

test('queue sheet locates a distant current song and preserves the underlying view', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 740 })
  await page.addInitScript(() => {
    const queue = Array.from({ length: 120 }, (_, index) => ({ id: String(index + 1), title: `驻留队列歌曲 ${index}`, artists: [{ name: '测试歌手' }] }))
    localStorage.setItem('music.playback.v1', JSON.stringify({ queue, history: queue.slice(0, 50), index: 114, position: 0 }))
  })
  await page.goto('/history?from=queue-sheet')
  const main = page.locator('#main-content')
  await expect(main.getByRole('listitem')).toHaveCount(50)
  await main.evaluate((element) => { Reflect.set(element, 'queueView', true); element.scrollTop = 280 })
  const originalScroll = await main.evaluate((element) => element.scrollTop)
  const trigger = page.getByRole('button', { name: '播放队列' })
  await trigger.focus()
  await page.keyboard.press('l')
  const sheet = page.getByRole('dialog', { name: '播放队列' })
  await expect(sheet.getByRole('listitem')).toHaveCount(120)
  await expect(sheet).toBeVisible()
  await expect(page).toHaveURL('/history?from=queue-sheet')
  const current = sheet.getByRole('button', { name: '驻留队列歌曲 114 测试歌手', exact: true })
  await expect(current).not.toBeInViewport()
  await sheet.getByRole('button', { name: '定位当前歌曲' }).click()
  await expect(current).toBeInViewport()
  await expect(current).toBeFocused()
  await expect(current).toHaveAttribute('aria-current', 'true')
  await sheet.getByRole('button', { name: '上移 驻留队列歌曲 114', exact: true }).focus()
  await page.keyboard.press('Enter')
  await expect(sheet.getByRole('listitem').nth(113)).toContainText('驻留队列歌曲 114')

  const rows = sheet.getByRole('listitem')
  async function dragCurrent() {
    const handle = await sheet.getByRole('button', { name: '拖动 驻留队列歌曲 114', exact: true }).boundingBox()
    const target = await rows.nth(111).boundingBox()
    if (!handle || !target) throw new Error('Queue sheet drag rows must be visible')
    const x = handle.x + handle.width / 2
    const startY = handle.y + handle.height / 2
    const endY = target.y + target.height / 2
    await page.mouse.move(x, startY)
    await page.mouse.down()
    await page.mouse.move(x, endY, { steps: 8 })
    await expect(rows.nth(113)).toHaveAttribute('data-queue-dragging', 'true')
  }
  await dragCurrent()
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(sheet).toBeVisible()
  await expect(rows.nth(113)).toContainText('驻留队列歌曲 114')
  await dragCurrent()
  await page.mouse.up()
  await expect(rows.nth(111)).toContainText('驻留队列歌曲 114')

  await sheet.getByRole('button', { name: '清空队列', exact: true }).click()
  const confirmation = page.getByRole('alertdialog', { name: '清空播放队列？' })
  await expect(confirmation.getByRole('button', { name: '取消' })).toBeFocused()
  await confirmation.getByRole('button', { name: '取消' }).click()
  await expect(sheet.getByRole('listitem')).toHaveCount(120)
  await sheet.getByRole('button', { name: '关闭播放队列' }).click()
  await expect(sheet).toHaveCount(0)
  await expect(trigger).toBeFocused()
  expect(await main.evaluate((element) => Reflect.get(element, 'queueView'))).toBe(true)
  expect(await main.evaluate((element) => element.scrollTop)).toBe(originalScroll)
})
