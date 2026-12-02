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
  const acceptance = mode === 'acceptance'

  return {
    cacheDir: acceptance ? 'node_modules/.vite-acceptance' : undefined,
    plugins: [react(), tailwindcss()],
    // Keep first use of the optional worker from triggering a Vite reload.
    optimizeDeps: { exclude: ['@ffmpeg/ffmpeg'] },
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    server: {
      proxy: !acceptance && proxyTarget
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
