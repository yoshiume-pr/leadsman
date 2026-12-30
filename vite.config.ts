import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/**
 * Fontsource の CSS は woff2 の後ろに woff（古いブラウザ用の控え）も並べている。
 * このエディタは Edge / Chrome 専用（File System Access API）で、woff2 は読めるので、
 * woff は束ねない。束ねると同梱の書体が 2 倍の大きさになる（字の範囲ごとに 100 個超）。
 */
function fontsourceWoff2Only(): Plugin {
  return {
    name: 'fontsource-woff2-only',
    enforce: 'pre',
    transform(code, id) {
      const path = id.split('?')[0].replaceAll('\\', '/')
      if (!path.includes('/@fontsource/') || !path.endsWith('.css')) return null
      return code.replace(/,\s*url\([^)]+\.woff\)\s*format\(['"]woff['"]\)/g, '')
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  // 設定の「このアプリについて」に出す版。正本は tauri.conf.json（インストーラの版と同じになる）
  define: {
    __APP_VERSION__: JSON.stringify(
      JSON.parse(readFileSync(new URL('./src-tauri/tauri.conf.json', import.meta.url), 'utf8')).version,
    ),
  },
  plugins: [react(), fontsourceWoff2Only()],
  // Tauri の窓は tauri.conf.json の devUrl（5173）を見に行く。別の番号に逃げられると窓が空になるので固定する
  server: { port: 5173, strictPort: true },
})
