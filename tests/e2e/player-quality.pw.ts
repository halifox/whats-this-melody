import { expect, test } from '@playwright/test'
import { mountNeteaseFixture } from './netease-fixture'

for (const width of [320, 1024, 1280]) {
  test(`player quality fits the label and file size at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 740 })
    await page.addInitScript((width) => {
      localStorage.setItem('music.preferences', JSON.stringify({ songLevel: width === 320 ? 'lossless' : 'hires' }))
      localStorage.setItem('music.playback.v1', JSON.stringify({
        queue: [{ id: '100', title: '音质验收音轨', artists: [] }],
        history: [],
        index: 0,
      }))
    }, width)
    await mountNeteaseFixture(page, ({ path }) => ({
      code: 200,
      data: path === '/xeapi/song/music/detail/get' ? Object.fromEntries(Object.entries({
        l: 4.1, m: 6.2, h: 10.3, sq: 32.7, hr: 128, je: 102.9, jm: 181.1, sk: 31.9,
      }).map(([key, size]) => [key, { size: size * 1048576 }])) : [],
    }))
    await page.goto('/wyy')
    const bar = page.getByRole('contentinfo', { name: '播放器' })
    if (width === 320) await bar.getByRole('button', { name: '音量与音质' }).click()
    const sound = width === 320 ? page.getByRole('dialog', { name: '音量与音质' }) : bar
    const quality = sound.getByRole('combobox', { name: '播放音质' })
    const label = quality.locator('[data-slot="select-value"]')
    await expect(label).toHaveText(width === 320 ? '无损音质 SQ' : '高解析度无损 Hi-Res')
    expect(await label.evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1)

    await quality.press('Enter')
    const option = page.getByRole('option', { name: '高解析度无损 Hi-Res' })
    const size = option.getByText('128.0 MB')
    await expect(size).toBeVisible()
    await expect.poll(() => size.evaluate((element) => {
      const label = element.previousElementSibling!
      const text = document.createRange()
      text.selectNodeContents(label)
      return element.getBoundingClientRect().left - text.getBoundingClientRect().right
    })).toBeGreaterThanOrEqual(4)
    await expect.poll(() => size.evaluate((element) => {
      const item = element.closest('[role="option"]')!
      return item.getBoundingClientRect().right - element.getBoundingClientRect().right -
        parseFloat(getComputedStyle(item).paddingRight)
    })).toBeGreaterThanOrEqual(-1)
    const sizes = page.getByRole('option').getByText(/^[\d.]+ MB$/)
    await expect(sizes).toHaveCount(8)
    const edges = await sizes.evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().right))
    expect(Math.max(...edges) - Math.min(...edges)).toBeLessThanOrEqual(1)
    const menu = page.getByRole('listbox')
    const menuBounds = (await menu.boundingBox())!
    expect(menuBounds.x).toBeGreaterThanOrEqual(0)
    expect(menuBounds.x + menuBounds.width).toBeLessThanOrEqual(width + 1)
    if (width > 320) {
      await expect.poll(async () => {
        const menuBounds = (await menu.boundingBox())!
        const buttonBounds = (await quality.boundingBox())!
        return Math.abs(menuBounds.x + menuBounds.width - buttonBounds.x - buttonBounds.width)
      }).toBeLessThanOrEqual(1)
    }
  })
}

test('the compact sound popover and its menu close when desktop controls become visible', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 680 })
  await page.addInitScript(() => localStorage.setItem('music.playback.v1', JSON.stringify({
    queue: [{ id: '100', title: '音量弹层验收音轨', artists: [] }], history: [], index: 0,
  })))
  await mountNeteaseFixture(page)
  await page.goto('/wyy/history')
  const bar = page.getByRole('contentinfo', { name: '播放器' })
  const sound = page.getByRole('dialog', { name: '音量与音质' })
  await bar.getByRole('button', { name: '音量与音质' }).click()
  await sound.getByRole('combobox', { name: '播放音质' }).press('Enter')
  await expect(page.getByRole('listbox')).toBeVisible()

  await page.setViewportSize({ width: 1280, height: 680 })
  await expect(sound).toBeHidden()
  await expect(page.getByRole('listbox')).toBeHidden()
  await expect(bar.getByRole('combobox', { name: '播放音质' })).toBeVisible()
})

test('the Hi-Res badge stays clear of song titles and times in desktop and mobile lists', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 740 })
  await page.addInitScript(() => localStorage.setItem('music.preferences', JSON.stringify({ theme: 'dark', showSongQuality: true })))
  await mountNeteaseFixture(page, ({ path }) => path === '/xeapi/cloudsearch/pc' ? {
    code: 200, result: { songs: [{ id: 100, name: '高解析验收歌曲', level: 'hires', dt: 150000 }], songCount: 1 },
  } : { code: 200 })
  await page.goto('/wyy/search/songs?keyword=高解析')
  const table = page.getByRole('table', { name: '歌曲' })
  const badge = table.getByText('高解析度无损 Hi-Res', { exact: true })
  await expect(badge).toBeVisible()
  const desktop = await badge.evaluate((element) => {
    const cell = element.closest('td')!
    const text = document.createRange()
    text.selectNodeContents(element)
    return {
      badgeRight: element.getBoundingClientRect().right,
      textRight: text.getBoundingClientRect().right,
      cellRight: cell.getBoundingClientRect().right,
    }
  })
  expect(desktop.badgeRight).toBeLessThanOrEqual(desktop.cellRight)
  expect(desktop.textRight).toBeLessThanOrEqual(desktop.badgeRight)
  await expect(table.locator('tbody tr').first().locator('td').first()).toHaveText('1')

  await page.setViewportSize({ width: 320, height: 620 })
  const songs = page.getByRole('list', { name: '歌曲' })
  const mobileBadge = songs.getByText('高解析度无损 Hi-Res', { exact: true })
  const name = songs.getByRole('button', { name: '播放 高解析验收歌曲', exact: true })
  await expect(mobileBadge).toBeVisible()
  const titleBounds = (await name.boundingBox())!
  const badgeBounds = (await mobileBadge.boundingBox())!
  const timeBounds = (await songs.getByText('2:30', { exact: true }).boundingBox())!
  expect(badgeBounds.y).toBeGreaterThanOrEqual(titleBounds.y + titleBounds.height)
  expect(badgeBounds.x + badgeBounds.width).toBeLessThanOrEqual(timeBounds.x)
})
