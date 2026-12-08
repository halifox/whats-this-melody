export const metadata = { title: "专辑" }

import { RequireQuery } from '@/app/require-query'
import { AlbumPage } from '@/features/catalog/album-page'

export default function Page() {
  return <RequireQuery names={['id']}><AlbumPage /></RequireQuery>
}
