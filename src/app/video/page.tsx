import { RequireQuery } from '@/app/require-query'
import { VideoPage } from '@/features/media/video'

export default function Page() {
  return <RequireQuery names={['id']}><VideoPage /></RequireQuery>
}
