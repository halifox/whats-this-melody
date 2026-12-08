import { RequireQuery } from '@/app/wyy/require-query'
import { StreamingPlaylist } from '@/features/streaming/library'

export const metadata = { title: "流媒体歌单" }

export default function Page() {
  return <RequireQuery names={['id']}><StreamingPlaylist /></RequireQuery>
}
