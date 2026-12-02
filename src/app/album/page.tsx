import { RequireQuery } from '@/app/require-query'
import { AlbumPage } from '@/features/catalog/catalog-details'

export default function Page() {
  return <RequireQuery names={['id']}><AlbumPage /></RequireQuery>
}
