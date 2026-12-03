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
