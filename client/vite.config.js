import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const target = env.VITE_DEV_PROXY_TARGET || 'http://localhost:4000'
  return {
    plugins: [react()],
    server: {
      port: Number(env.VITE_DEV_PORT || 5173),
      strictPort: true,
      proxy: { '/api': target, '/socket.io': { target, ws: true } },
    },
    build: { rollupOptions: { output: { manualChunks: { motion: ['framer-motion'] } } } },
  }
})
