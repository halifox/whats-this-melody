export const metadata = { title: '视频' }

import { RequireQuery } from '@/app/wyy/require-query'
import { VideoPage } from '@/features/media/video'

export default function Page() {
  return <RequireQuery names={['id']}><VideoPage /></RequireQuery>
}
