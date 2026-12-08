export const metadata = { title: "歌单" }

import { RequireQuery } from '@/app/wyy/require-query'
import { PlaylistPage } from '@/features/catalog/playlist-page'

export default function Page() {
  return <RequireQuery names={['id']}><PlaylistPage /></RequireQuery>
}
