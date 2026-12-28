import react from '@vitejs/plugin-react'
import compression from 'compression'
import { defineConfig } from 'vite'

const allowedHosts = ['.ngrok-free.app']

/** Vite sends its files uncompressed. Over ngrok to a phone that is 14 MB instead of 3. */
const compress = {
  name: 'compress',
  configureServer: ({ middlewares }) => void middlewares.use(compression()),
  configurePreviewServer: ({ middlewares }) => void middlewares.use(compression()),
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), compress],
  server: { allowedHosts },
  preview: { allowedHosts },
})
