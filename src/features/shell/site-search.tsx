import { useQuery } from '@tanstack/react-query'
import { Clipboard, Clock3, Copy, Flame, MoreHorizontal, Search, Trash2, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useRouter, usePathname, useSearchParams } from 'next/navigation'
import { createSerializer, parseAsString, useQueryState } from 'nuqs'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { Button } from '@/components/ui/button'
import { Autocomplete } from '@base-ui/react/autocomplete'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Spinner } from '@/components/ui/spinner'
import { InputGroup, InputGroupInput, InputGroupAddon, InputGroupButton } from '@/components/ui/input-group'
import { Kbd } from '@/components/ui/kbd'
import { toast } from '@/components/ui/toast'
import { usePreferences } from '@/features/settings/preferences'
import { QqError, field as qqField, qqRequest, rows } from '@/features/qq/qq-api'
import { neteaseAxios as axios } from '@/features/netease/protocol/client'
import { isQqPath } from '@/lib/music-platform'
import { localJsonStorage, onLocalStorageChange } from '@/lib/local-storage'

const historyKey = 'music.search-history'
const limit = 30
const hotSearchLimit = 20

interface SearchHistory {
  history: string[]
  remember: (term: string) => void
  clear: () => void
}

const useSearchHistory = create<SearchHistory>()(persist(
  (set) => ({
    history: [],
    remember: (term) => set(({ history }) => ({
      history: [term, ...history.filter((item) => item !== term)].slice(0, limit),
    })),
    clear: () => set({ history: [] }),
  }),
  {
    name: historyKey,
    skipHydration: true,
    storage: localJsonStorage<string[]>(),
    partialize: ({ history }) => history,
    merge: (stored, state) => ({
      ...state,
      history: Array.isArray(stored) ? stored.filter((term): term is string => typeof term === 'string').slice(0, limit) : [],
    }),
  },
))
onLocalStorageChange(historyKey, useSearchHistory.persist.rehydrate)

const keywordParser = parseAsString.withDefault('')
const serializeSearch = createSerializer({ keyword: keywordParser })

type HotTerm = { searchWord: string; score?: number; content?: string; badge?: string; iconType?: number; iconUrl?: string }
type SearchOption = { label: string; value: string; action: 'suggestion' | 'history' | 'hot'; rank?: number; hot?: HotTerm }
type SearchGroup = { value: string; items: SearchOption[] }

export function SiteSearch() {
  const preferences = usePreferences()
  const pathname = usePathname()
  const search = useSearchParams().toString()
  const router = useRouter()
  const [committedKeyword] = useQueryState('keyword', keywordParser)
  const qq = isQqPath(pathname)
  const searchPath = pathname.replace(/^\/(?:qq|wyy)(?=\/)/, '')
  const keyword = searchPath.startsWith('/search') ? committedKeyword : ''
  const syncKey = preferences.searchInputBehavior === 'sync' ? `${pathname}?${search}` : null
  const [focused, setFocused] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const [clipboardMenu, setClipboardMenu] = useState(false)
  const [confirmHistory, setConfirmHistory] = useState(false)
  const history = useSearchHistory((state) => state.history)
  const remember = useSearchHistory((state) => state.remember)
  const clearHistory = useSearchHistory((state) => state.clear)
  const [debounced, setDebounced] = useState('')
  const [input, setInput] = useState(keyword)
  const [lastSync, setLastSync] = useState({ key: syncKey, keyword })
  const field = useRef<HTMLInputElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const historyAction = useRef<HTMLButtonElement>(null)
  const clipboardTrigger = useRef<HTMLButtonElement>(null)
  const focusPastedInput = useRef(false)

  if (lastSync.key !== syncKey || lastSync.keyword !== keyword) {
    setLastSync({ key: syncKey, keyword })
    if (syncKey !== null) setInput(keyword)
  }

  const defaultSearch = useQuery({
    queryKey: ['search-default', preferences.realIP, preferences.useRealIP],
    queryFn: ({ signal }) => axios.get<{ data?: { showKeyword?: string; realkeyword?: string } }>('/search/default', { signal }).then(({ data }) => data),
    enabled: !qq && preferences.enableSearchKeyword,
    staleTime: 60_000,
    retry: false,
  })
  const defaultKeyword = !qq && preferences.enableSearchKeyword ? defaultSearch.data?.data : undefined
  const typed = input.trim()

  useEffect(() => { void useSearchHistory.persist.rehydrate() }, [])

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebounced(typed), 250)
    return () => window.clearTimeout(timeout)
  }, [typed])

  const hot = useQuery({
    queryKey: ['search-hot', qq, preferences.realIP, preferences.useRealIP],
    queryFn: async ({ signal }) => {
      if (!qq) return axios.get<{ data?: HotTerm[] }>('/search/hot/detail', { signal }).then(({ data }) => data.data ?? [])
      try {
        const result = await qqRequest('search/hot', {}, signal)
        return rows(result.hotkeys).map((item): HotTerm => {
          const description = qqField(item.description)
          return {
            searchWord: qqField(item.keyword),
            badge: description === '正在热搜' ? undefined : description || undefined,
          }
        })
      } catch (error) {
        if (error instanceof QqError && error.status === 422) return []
        throw error
      }
    },
    enabled: focused && !typed && preferences.showHotSearch,
    staleTime: 15 * 60 * 1000,
  })
  const suggestions = useQuery({
    queryKey: ['search-suggestions', qq, preferences.realIP, preferences.useRealIP, debounced],
    queryFn: async ({ signal }) => {
      if (!qq) return axios.get<{ result?: { allMatch?: { keyword: string }[] } }>(
        '/search/suggest',
        { params: { keywords: debounced, type: 'mobile' }, signal },
      ).then(({ data }) => data.result?.allMatch ?? [])
      try {
        const result = await qqRequest('search/suggest', { keyword: debounced.slice(0, 60) }, signal)
        return Array.isArray(result.suggestions) ? result.suggestions.flatMap((keyword) =>
          typeof keyword === 'string' && keyword ? [{ keyword }] : []) : []
      } catch (error) {
        if (error instanceof QqError && error.status === 422) return []
        throw error
      }
    },
    enabled: focused && Boolean(debounced) && preferences.enableSearchKeyword,
  })
  const suggestionTerms = preferences.enableSearchKeyword && typed === debounced ? suggestions.data?.slice(0, 8) ?? [] : []
  const hotTerms = preferences.showHotSearch && Array.isArray(hot.data)
    ? hot.data.filter(({ searchWord }) => searchWord?.trim()).slice(0, hotSearchLimit)
    : []
  const groups: SearchGroup[] = []
  if (typed && suggestionTerms.length) {
    groups.push({ value: '搜索建议', items: suggestionTerms.map(({ keyword }) => ({ label: keyword, value: keyword, action: 'suggestion' })) })
  }
  if (!typed && preferences.showSearchHistory && history.length) {
    groups.push({
      value: '最近搜索',
      items: [
        ...history.map((term): SearchOption => ({ label: term, value: term, action: 'history' })),
      ],
    })
  }
  if (!typed && hotTerms.length) {
    groups.push({ value: '热搜榜', items: hotTerms.map((hot, index) => ({ label: hot.searchWord, value: hot.searchWord, action: 'hot', rank: index + 1, hot })) })
  }

  function submitSearch(value: string) {
    const term = (qq ? value.trim().slice(0, 60) : value.trim()) || defaultKeyword?.realkeyword?.trim()
    if (!term) return
    remember(term)
    setFocused(false)
    field.current?.blur()
    setInput(preferences.searchInputBehavior === 'clear' ? '' : term)
    router.push(serializeSearch(qq ? '/qq/search/songs' : '/wyy/search/songs', { keyword: term }))
  }

  async function pasteClipboard(searchNow: boolean) {
    try {
      const value = await navigator.clipboard.readText()
      if (!value.trim()) {
        toast.add({ title: '剪贴板中没有可搜索的文本', type: 'info' })
        return
      }
      if (searchNow) submitSearch(value)
      else {
        focusPastedInput.current = true
        field.current?.focus()
        setInput(input + value)
        setDismissed(false)
      }
    } catch {
      toast.add({ title: '无法读取剪贴板', description: '请允许剪贴板权限，或手动粘贴关键词。', type: 'error' })
    }
  }

  async function copyInput() {
    try {
      await navigator.clipboard.writeText(input)
      toast.add({ title: '已复制搜索框内容', type: 'success' })
    } catch {
      toast.add({ title: '无法访问剪贴板', type: 'error' })
    }
  }

  return (
    <form role="search" onSubmit={(event) => { event.preventDefault(); submitSearch(input) }} className="w-full min-w-0 sm:max-w-sm"
      onBlur={(event) => {
        if (clipboardMenu || confirmHistory || event.currentTarget.contains(event.relatedTarget) || panel.current?.contains(event.relatedTarget)) return
        setFocused(false)
        if (preferences.searchInputBehavior === 'clear') setInput('')
        else if (preferences.searchInputBehavior === 'sync') setInput(keyword)
      }}>
      <Autocomplete.Root items={groups} filter={null} value={input} openOnInputClick
        open={focused && !dismissed && !clipboardMenu && !confirmHistory && (groups.length > 0 || (typed ? preferences.enableSearchKeyword : preferences.showHotSearch))} highlightItemOnHover={false}
        onOpenChange={(open, details) => {
          if (open || ['escape-key', 'focus-out', 'outside-press'].includes(details.reason)) setDismissed(!open)
        }}
        onValueChange={(value, details) => {
          if (details.reason === 'item-press') { submitSearch(value); return }
          if (details.reason !== 'input-change') return
          setInput(value)
          setDismissed(false)
        }}>
        <Autocomplete.InputGroup render={<InputGroup />}>
        <Autocomplete.Input render={<InputGroupInput />} ref={field} aria-label={qq ? "搜索 QQ 音乐" : "搜索音乐"} autoComplete="off" spellCheck={false}
          onContextMenu={(event) => {
            event.preventDefault()
            clipboardTrigger.current?.focus()
            focusPastedInput.current = false
            setDismissed(true)
            setClipboardMenu(true)
          }}
          placeholder={defaultKeyword?.showKeyword || (qq ? '搜索歌曲、歌手或歌单' : '搜索歌曲、歌手或播客')} data-shell-search
          onKeyDown={(event) => {
            // The typeable popup keeps option navigation on the input; its separate action needs a Tab entry.
            if (event.key === 'Tab' && !event.shiftKey && !input && !dismissed && historyAction.current) {
              event.preventDefault()
              historyAction.current.focus()
            }
          }}
          onFocus={() => {
            if (preferences.searchInputBehavior === 'sync' && !focused) setInput(keyword)
            setFocused(true)
            setDismissed(false)
          }} />
          <InputGroupAddon><Search aria-hidden="true" /></InputGroupAddon>
          <InputGroupAddon align="inline-end">
            {input ? <InputGroupButton variant="ghost" size="icon-xs" aria-label="清空搜索" onFocus={() => setDismissed(true)} onClick={() => {
              field.current?.focus()
              setInput('')
              setDismissed(false)
            }}><X aria-hidden="true" /></InputGroupButton>
              : <Kbd className="hidden sm:inline-flex">/</Kbd>}
            <DropdownMenu open={clipboardMenu} onOpenChange={(open) => {
              setClipboardMenu(open)
              setDismissed(true)
              if (open) {
                focusPastedInput.current = false
                setFocused(false)
              }
            }}>
              <DropdownMenuTrigger ref={clipboardTrigger} onFocus={() => setDismissed(true)} aria-label="搜索框操作"
                render={<InputGroupButton variant="ghost" size="icon-xs" />}><MoreHorizontal /></DropdownMenuTrigger>
              <DropdownMenuContent align="end" finalFocus={() => focusPastedInput.current ? field.current : clipboardTrigger.current}>
                <DropdownMenuGroup>
                  {input && <DropdownMenuItem onClick={() => void copyInput()}><Copy />复制搜索框内容</DropdownMenuItem>}
                  <DropdownMenuItem onClick={() => void pasteClipboard(false)}><Clipboard />粘贴至搜索框</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => void pasteClipboard(true)}><Search />粘贴并搜索</DropdownMenuItem>
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </InputGroupAddon>
        </Autocomplete.InputGroup>
        <Autocomplete.Portal>
        <Autocomplete.Positioner sideOffset={6} align="start" className="isolate z-50">
        <Autocomplete.Popup ref={panel} className="max-h-(--available-height) w-(--anchor-width) max-w-(--available-width) overflow-y-auto rounded-lg bg-popover text-popover-foreground shadow-md ring-1 ring-foreground/10">
          {((typed && preferences.enableSearchKeyword && (typed !== debounced || suggestions.isFetching)) || (!typed && preferences.showHotSearch && hot.isPending)) && <Autocomplete.Status className="flex items-center gap-2 p-3"><Spinner />正在加载{typed ? '搜索建议' : '热搜榜'}…</Autocomplete.Status>}
          {(typed ? suggestions.isError && typed === debounced : preferences.showHotSearch && hot.isError) && <Alert variant="destructive"><AlertDescription>{typed ? '搜索建议' : '热搜榜'}加载失败。<Button type="button" variant="outline" size="sm" onClick={() => void (typed ? suggestions : hot).refetch()}>重试</Button></AlertDescription></Alert>}
          {(typed ? typed === debounced && suggestions.isSuccess && !suggestionTerms.length : preferences.showHotSearch && hot.isSuccess && !hotTerms.length) && <Autocomplete.Status className="p-3 text-sm text-muted-foreground">{typed ? '暂无搜索建议，可直接按 Enter 搜索。' : '暂无热搜。'}</Autocomplete.Status>}
          <Autocomplete.List className="p-1" aria-label="搜索建议">
            {(group: SearchGroup, index: number) => (
              <Autocomplete.Group key={group.value} items={group.items}>
                {index > 0 && <Autocomplete.Separator />}
                <Autocomplete.GroupLabel className="px-2 py-1.5 text-xs text-muted-foreground">{group.value}</Autocomplete.GroupLabel>
                <Autocomplete.Collection>
                  {(option: SearchOption) => {
                    const hot = option.hot
                    const badge = hot?.badge ?? (hot?.iconUrl ? hot.iconType === 1 ? 'HOT' : 'UP' : undefined)
                    return (
                      <Autocomplete.Item className="relative flex w-full cursor-default items-center gap-2 rounded-md px-2 py-1 text-sm outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground [&_svg]:size-4 [&_svg]:shrink-0" key={`${option.action}:${option.value}`} value={option}>
                        {option.action === 'history' && <Clock3 aria-hidden="true" />}
                        {option.action === 'suggestion' && <Search aria-hidden="true" />}
                        {option.rank && <span aria-hidden="true" className="w-5 shrink-0 text-center tabular-nums">{option.rank}</span>}
                        <span className="grid min-w-0 flex-1">
                          <span className="flex items-center gap-1">
                            <span className="truncate">{option.label}</span>
                            {badge && <Badge variant={hot?.iconType === 1 ? 'destructive' : 'secondary'} className="max-w-20"><span className="truncate" title={badge}>{badge}</span></Badge>}
                          </span>
                          {hot?.content && <span className="truncate text-xs text-muted-foreground" title={hot.content}>{hot.content}</span>}
                        </span>
                        {hot?.score !== undefined && <span className="flex items-center gap-1 text-xs text-muted-foreground tabular-nums"><Flame aria-hidden="true" />{hot.score}</span>}
                      </Autocomplete.Item>
                    )
                  }}
                </Autocomplete.Collection>
              </Autocomplete.Group>
            )}
          </Autocomplete.List>
        {!typed && preferences.showSearchHistory && history.length > 0 && <Button ref={historyAction} type="button" variant="ghost" size="sm" className="m-1" onKeyDown={(event) => {
          if (event.key === 'Tab' && event.shiftKey) {
            event.preventDefault()
            field.current?.focus()
          }
        }} onClick={() => setConfirmHistory(true)}><Trash2 data-icon="inline-start" />清除搜索历史</Button>}
        </Autocomplete.Popup>
        </Autocomplete.Positioner>
        </Autocomplete.Portal>
      </Autocomplete.Root>
      <AlertDialog open={confirmHistory} onOpenChange={setConfirmHistory}>
        <AlertDialogContent finalFocus={field}>
          <AlertDialogHeader>
            <AlertDialogTitle>清除搜索历史</AlertDialogTitle>
            <AlertDialogDescription>确认清除全部搜索历史？这将无法恢复。</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction type="button" variant="destructive" onClick={() => {
              clearHistory()
              setConfirmHistory(false)
            }}>确认清除</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <Button type="submit" hidden>搜索</Button>
    </form>
  )
}
