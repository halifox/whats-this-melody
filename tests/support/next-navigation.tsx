import { NuqsTestingAdapter, type UrlUpdateEvent } from 'nuqs/adapters/testing'
import { createContext, useCallback, useContext, useMemo, useState, type ComponentProps, type ReactNode } from 'react'
import { vi } from 'vitest'

const NavigationContext = createContext<{ url: URL; push: (href: string) => void } | null>(null)

export function MemoryNavigation({ initialPath = '/', children }: { initialPath?: string; children: ReactNode }) {
  const [url, setUrl] = useState(() => new URL(initialPath, 'https://splayer.test'))
  const push = useCallback((href: string) => setUrl((current) => new URL(href, current)), [])
  const navigation = useMemo(() => ({ url, push }), [url, push])
  const onUrlUpdate = useCallback(({ queryString }: UrlUpdateEvent) => push(queryString || '?'), [push])
  return <NavigationContext.Provider value={navigation}>
    <NuqsTestingAdapter searchParams={url.search} hasMemory onUrlUpdate={onUrlUpdate}>{children}</NuqsTestingAdapter>
  </NavigationContext.Provider>
}

function useNavigation() {
  const navigation = useContext(NavigationContext)
  if (!navigation) throw new Error('Wrap navigation tests with MemoryNavigation')
  return navigation
}

vi.mock('next/navigation', async (importOriginal) => ({
  ...await importOriginal<typeof import('next/navigation')>(),
  useRouter: function useRouter() { return { push: useNavigation().push } },
  usePathname: function usePathname() { return useNavigation().url.pathname },
  useSearchParams: function useSearchParams() { return useNavigation().url.searchParams },
}))

vi.mock('next/link', () => ({
  default: function Link({ href, onClick, ...props }: ComponentProps<'a'>) {
    const { push } = useNavigation()
    return <a {...props} href={href} onClick={(event) => {
      onClick?.(event)
      if (event.defaultPrevented || !href) return
      event.preventDefault()
      push(href)
    }} />
  },
}))
