import { expect, test } from '@playwright/test'
import { createToneWav } from './audio-fixture'
import { mountNeteaseFixture } from './netease-fixture'

for (const width of [320, 1440]) {
  test(`recent rows match player metadata and retain queue actions at ${width}px`, async ({ page }) => {
    await mountNeteaseFixture(page)
    await page.setViewportSize({ width, height: 844 })
    await page.addInitScript(() => {
      const history = ['很长的歌曲名称'.repeat(8), '另一首历史歌曲'].map((title, index) => ({
        id: String(index + 1), title, artists: [{ name: '很长的歌手名称'.repeat(8) }],
      }))
      localStorage.setItem('music.playback.v1', JSON.stringify({ queue: [history[0]], history, index: 0, position: 0 }))
    })
    await page.goto('/wyy/history')
    const main = page.locator('#main-content')
    const rows = main.getByRole('listitem')
    await expect(rows).toHaveCount(2)
    const current = rows.first().getByRole('button').first()
    const cover = rows.first().locator('[data-slot="avatar"]')
    const player = page.getByRole('contentinfo', { name: '播放器' }).locator('[data-player-zone="track"]')
    await expect(cover).toBeVisible()
    const coverSize = await cover.evaluate((element) => element.getBoundingClientRect().width)
    expect(coverSize).toBe(width < 640 ? 36 : 40)
    const typography = async (locator: typeof current) => locator.evaluate((element) => {
      const style = getComputedStyle(element)
      return [style.fontSize, style.fontWeight, style.lineHeight, style.textOverflow, style.whiteSpace]
    })
    expect(await typography(current.locator('span.truncate').first())).toEqual(await typography(player.locator('span.truncate').first()))
    expect(await typography(current.locator('span.truncate').nth(1))).toEqual(await typography(player.locator('span.truncate').nth(1)))
    const bounds = await main.evaluate((element) => ({ width: element.clientWidth, scrollWidth: element.scrollWidth }))
    expect(bounds.scrollWidth).toBeLessThanOrEqual(bounds.width)
    await rows.nth(1).getByRole('button', { name: '加入队列', exact: true }).click()
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('music.playback.v1') ?? '{}').queue.length)).toBe(2)
    await expect(rows).toHaveCount(2)
    await main.getByRole('button', { name: '清空历史', exact: true }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: '取消', exact: true }).click()
    await expect(rows).toHaveCount(2)
    await expect(page.getByRole('contentinfo', { name: '播放器' })).toBeInViewport()
  })
}

test('the queue and recent history show the same artist line as the player for incomplete credits', async ({ page }) => {
  await mountNeteaseFixture(page)
  const audio = '/fixtures/history-cover-tone.wav'
  await page.route(`**${audio}`, (route) => route.fulfill({ contentType: 'audio/wav', body: createToneWav() }))
  const tracks = [
    { id: '00130QSx4Vttvz', source: 'qq', title: '合作歌曲', artists: [{ name: ' 第一位歌手 ' }, { name: '' }, { name: '第二位歌手' }] },
    { id: '10', source: 'netease', title: '暂无歌手资料', artists: [{ name: '  ' }], url: audio },
  ]
  await page.addInitScript((queue) => localStorage.setItem('music.playback.v1', JSON.stringify({
    queue, history: queue, index: 0, position: 0,
  })), tracks)

  for (const width of [320, 1440]) {
    await page.setViewportSize({ width, height: 780 })
    for (const path of ['/wyy/queue', '/wyy/history', '/qq/queue', '/qq/history']) {
      await page.goto(path)
      const main = page.locator('#main-content')
      const first = main.getByRole('button', { name: '合作歌曲 第一位歌手 / 第二位歌手', exact: true })
      const second = main.getByRole('button', { name: '暂无歌手资料 未知歌手', exact: true })
      await expect(first.locator('span.truncate')).toHaveText(['合作歌曲', '第一位歌手 / 第二位歌手'])
      await expect(second.locator('span.truncate')).toHaveText(['暂无歌手资料', '未知歌手'])
      const bar = page.getByRole('contentinfo', { name: '播放器' })
      const trackInfo = bar.getByRole('button', { name: '打开正在播放', exact: true })
      await expect(trackInfo.locator('span.truncate')).toHaveText(['合作歌曲', '第一位歌手 / 第二位歌手'])
      await second.locator('[data-slot="avatar"]').click()
      await expect(trackInfo.locator('span.truncate')).toHaveText(['暂无歌手资料', '未知歌手'])
      await expect(bar.getByRole('button', { name: '暂停', exact: true })).toBeVisible()
    }

    for (const [platform, sidebar] of [['qq', 'QQ 音乐导航'], ['wyy', '音乐导航']]) {
      if (platform === 'wyy') await page.goto('/wyy/history')
      const bar = page.getByRole('contentinfo', { name: '播放器' })
      await bar.getByRole('link', { name: '播放队列', exact: true }).click()
      await expect(page).toHaveURL(`/${platform}/queue`)
      await expect(page.getByRole('dialog', { name: '播放队列', exact: true })).toHaveCount(0)
      const queue = page.getByRole('main')
      const first = queue.getByRole('button', { name: '合作歌曲 第一位歌手 / 第二位歌手', exact: true })
      await expect(first.locator('span.truncate')).toHaveText(['合作歌曲', '第一位歌手 / 第二位歌手'])
      const second = queue.getByRole('button', { name: '暂无歌手资料 未知歌手', exact: true })
      await expect(second.locator('span.truncate')).toHaveText(['暂无歌手资料', '未知歌手'])
      if (width === 1440) await expect(page.getByRole('navigation', { name: sidebar, exact: true })).toBeVisible()
    }
  }
})
