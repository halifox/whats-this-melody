import { RequireQuery } from '@/app/require-query'
import { CommentPage } from '@/features/media/comments'

export default function Page() {
  return <RequireQuery names={['id']}><CommentPage /></RequireQuery>
}
