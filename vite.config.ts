import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  build: {
    // Course content (JSON) is bundled on purpose, so the main chunk is large.
    chunkSizeWarningLimit: 1500,
  },
})
