export const metadata = { title: '评论' }

import { RequireQuery } from '@/app/wyy/require-query'
import { CommentPage } from '@/features/media/comments'

export default function Page() {
  return <RequireQuery names={['id']}><CommentPage /></RequireQuery>
}
