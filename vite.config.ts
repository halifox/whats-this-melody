import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

const neteaseApiPath = '/api/netease'
const proxyRule = '^/api/netease(?=/|\\?|$)'

function rewriteNeteasePath(path: string) {
  const upstreamPath = path.slice(neteaseApiPath.length)
  return upstreamPath.startsWith('/') ? upstreamPath : `/${upstreamPath}`
}

export default defineConfig(({ mode }) => {
  const { VITE_NETEASE_PROXY_TARGET: proxyTarget } = loadEnv(mode, process.cwd())

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    server: {
      proxy: proxyTarget
        ? {
            [proxyRule]: {
              target: proxyTarget,
              changeOrigin: true,
              rewrite: rewriteNeteasePath,
            },
          }
        : undefined,
    },
  }
})
