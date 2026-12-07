import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const proxy = {
    '/api': {
      target: env.API_TARGET || 'http://127.0.0.1:8001',
      changeOrigin: true,
      rewrite: (path) => path.replace(/^\/api/, ''),
      configure: (server) => {
        server.on('proxyRes', (response) => {
          delete response.headers['www-authenticate']
        })
      },
    },
  }
  return { plugins: [react()], server: { proxy }, preview: { proxy } }
})
