import type { NextRequest } from 'next/server'
import { lastMusicPlatformCookie } from '@/lib/music-platform'

export function GET(request: NextRequest) {
  const lastPlatform = request.cookies.get(lastMusicPlatformCookie)?.value
  return new Response(null, {
    status: 307,
    headers: {
      Location: lastPlatform === 'qq' ? '/qq' : '/wyy',
      'Cache-Control': 'private, no-store',
    },
  })
}
