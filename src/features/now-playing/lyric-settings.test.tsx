// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { LyricSettings } from './lyric-settings'
import { resetLyricPreferences } from './lyric-preferences'

afterEach(() => { cleanup(); resetLyricPreferences() })

it('opens the collapsed filter section for an initial search target', () => {
  render(<LyricSettings focus="正则表达式" />)
  expect(screen.getByRole('button', { name: '歌词过滤' }).getAttribute('aria-expanded')).toBe('true')
  expect(screen.getByRole('textbox', { name: '正则表达式（每行一个）' })).toBeTruthy()
})

it('opens a newly targeted section without closing other sections', () => {
  const { rerender } = render(<LyricSettings focus="歌词来源" />)
  expect(screen.getByRole('button', { name: '歌词来源和样式' }).getAttribute('aria-expanded')).toBe('true')
  rerender(<LyricSettings focus="正则表达式" />)
  expect(screen.getByRole('button', { name: '歌词来源和样式' }).getAttribute('aria-expanded')).toBe('true')
  expect(screen.getByRole('button', { name: '歌词过滤' }).getAttribute('aria-expanded')).toBe('true')
})

it('updates the isolated live preview when bracket styles and translation change', async () => {
  const { default: userEvent } = await import('@testing-library/user-event')
  const user = userEvent.setup()
  render(<LyricSettings />)
  expect(screen.getByRole('group', { name: '歌词预览' })).toBeTruthy()
  expect(screen.getByRole('button', { name: /晚风（轻轻）吹过 The evening breeze/ })).toBeTruthy()
  await user.click(screen.getByRole('button', { name: '六角括号' }))
  expect(screen.getByRole('button', { name: /晚风〔轻轻〕吹过/ })).toBeTruthy()
  await user.click(screen.getByRole('button', { name: '自定义' }))
  await user.type(screen.getByRole('textbox', { name: '自定义替换内容' }), '【】')
  expect(screen.getByRole('button', { name: /晚风【轻轻】吹过/ })).toBeTruthy()
  await user.click(screen.getByRole('switch', { name: '显示翻译' }))
  expect(screen.queryByText('The evening breeze passes softly')).toBeNull()
  await user.click(screen.getByRole('button', { name: /灯火照亮归途/ }))
  expect(screen.getByRole('button', { name: /灯火照亮归途/ }).getAttribute('aria-current')).toBe('true')
});
