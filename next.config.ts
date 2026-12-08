import type { NextConfig } from 'next'

const wyySections = 'album|artist|cloud|comment|daily-songs|discover|like-songs|like|personal-fm|playlist|radio-hot|radio-type|radio|search|song|video'

const config: NextConfig = {
  async rewrites() {
    return [
      { source: '/:platform(qq|wyy)/settings/:rest*', destination: '/settings/:rest*' },
      { source: '/:platform(qq|wyy)/:section(history|queue)', destination: '/:section' },
      { source: '/wyy', destination: '/' },
      { source: `/wyy/:section(${wyySections})/:rest*`, destination: '/:section/:rest*' },
    ]
  },
  agentRules: false,
  poweredByHeader: false,
  logging: {
    incomingRequests: {
      // Old browser tabs can still send login credentials in the query string.
      ignore: [/^\/api\/qq-proxy\//, /^\/api\/netease\/(?:login\/(?:qr\/check|cellphone)|captcha\/(?:sent|verify))\/?(?:\?|$)/],
    },
  },
}

export default config
