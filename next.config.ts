import type { NextConfig } from 'next'

const config: NextConfig = {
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
