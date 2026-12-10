import { defineConfig } from 'vite'
import { devtools } from '@tanstack/devtools-vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

const apiTarget = process.env.CRM_API_URL || 'http://127.0.0.1:4310'
const extraAllowedHosts = (process.env.CRM_WEB_ALLOWED_HOSTS || '')
  .split(',')
  .map((item) => item.trim())
  .filter(Boolean)

const allowedHosts = ['localhost', '127.0.0.1', ...extraAllowedHosts]

const config = defineConfig({
  resolve: { tsconfigPaths: true },
  plugins: [devtools(), tailwindcss(), tanstackStart(), viteReact()],
  server: {
    host: process.env.CRM_UI_HOST || '127.0.0.1',
    port: Number(process.env.CRM_UI_PORT || 4312),
    allowedHosts,
    proxy: {
      '/api': {
        target: apiTarget,
        changeOrigin: false,
      },
    },
  },
  preview: {
    host: process.env.CRM_UI_HOST || '127.0.0.1',
    port: Number(process.env.CRM_UI_PORT || 4312),
    allowedHosts,
    proxy: {
      '/api': {
        target: apiTarget,
        changeOrigin: false,
      },
    },
  },
})

export default config
