export const metadata = { title: "歌曲百科" }

import { RequireQuery } from '@/app/wyy/require-query'
import { SongWikiPage } from '@/features/catalog/song-wiki-page'

export default function Page() {
  return <RequireQuery names={['id']}><SongWikiPage /></RequireQuery>
}
