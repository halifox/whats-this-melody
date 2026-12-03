// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { NuqsTestingAdapter } from 'nuqs/adapters/testing'
import { afterEach, expect, it, vi } from 'vitest'
import ErrorPage from './error'
import LegacyNotFound from './404/page'
import { RequireQuery } from './require-query'
import { StatusPage } from './status-page'

afterEach(cleanup)

it('explains missing parameters separately from an unknown address', () => {
  const view = render(<StatusPage status={403} />)
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('无法打开此页面')
  expect(screen.getByText(/链接缺少必需参数或参数无效/)).toBeTruthy()
  view.rerender(<StatusPage status={404} />)
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('找不到此页面')
  expect(screen.getByRole('link', { name: '返回首页' }).getAttribute('href')).toBe('/')
})

it('offers error recovery without exposing runtime details', () => {
  const reset = vi.fn()
  render(<ErrorPage error={Object.assign(new Error('private server credentials'), { digest: 'secret-digest' })} reset={reset} />)
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('页面加载失败')
  expect(document.body.textContent).not.toMatch(/private server credentials|secret-digest/)
  fireEvent.click(screen.getByRole('button', { name: '重试' }))
  expect(reset).toHaveBeenCalledOnce()
})

it('uses the framework not-found signal for the legacy alias', () => {
  expect(LegacyNotFound).toThrow('NEXT_HTTP_ERROR_FALLBACK;404')
})

it.each(['', '?id=%20%20'])('retains the /403 redirect for missing required parameters: %s', (searchParams) => {
  expect(() => render(<NuqsTestingAdapter searchParams={searchParams}>
    <RequireQuery names={['id']}><span>resource loaded</span></RequireQuery>
  </NuqsTestingAdapter>)).toThrow('NEXT_REDIRECT')
  expect(screen.queryByText('resource loaded')).toBeNull()
})

it('keeps valid opaque resource identifiers usable', () => {
  render(<NuqsTestingAdapter searchParams="?id=opaque-resource-id">
    <RequireQuery names={['id']}><span>resource loaded</span></RequireQuery>
  </NuqsTestingAdapter>)
  expect(screen.getByText('resource loaded')).toBeTruthy()
})
