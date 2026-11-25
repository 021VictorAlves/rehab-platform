import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: true, // Escuta em 0.0.0.0 (Permite acesso direto de celulares na rede Wi-Fi local)
    port: 5173,
  },
})
