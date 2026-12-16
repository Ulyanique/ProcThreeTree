// Keep dev-only imports out of the repository root served by branch-based Pages.
import { readFileSync } from 'node:fs'
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url)))
export default {
  plugins: [
    {
      name: 'studio-version',
      transformIndexHtml: {
        order: 'pre',
        handler(html) {
          return html.replaceAll('TREEGEN_VERSION_TOKEN', version)
        },
      },
    },
  ],
  root: 'editor',
  base: './',
  server: {
    // Arena's sandbox preview host is dynamic, so allow the preview domain without disabling Vite's host check.
    allowedHosts: ['.e2b.app'],
  },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    // Keep the gallery thumbnails outside the initial JS bundle; the offline build overrides this.
    assetsInlineLimit: 0,
  },
}
