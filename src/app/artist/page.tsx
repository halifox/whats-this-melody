import { redirectWithQuery, type PageQuery } from '@/app/redirect-with-query'

export default function Page({ searchParams }: { searchParams: PageQuery }) {
  return redirectWithQuery('/artist/songs', searchParams)
}
