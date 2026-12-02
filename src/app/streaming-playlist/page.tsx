import { RequireQuery } from '@/app/require-query'
import { StreamingPlaylist } from '@/features/streaming/library'

export default function Page() {
  return <RequireQuery names={['id']}><StreamingPlaylist /></RequireQuery>
}
