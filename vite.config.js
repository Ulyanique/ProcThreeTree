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
    {
      // Keep the package's synchronous study API intact for library consumers, but don't make
      // the editor's root barrel eagerly pull its full evidence tables into the application chunk.
      name: 'editor-lazy-study-data',
      transform(code, id) {
        if (!id.endsWith('/src/index.js')) return null
        const output = code.replace(
          "export { studyReference, compareStudy } from './studies/index.js'",
          '',
        )
        return output === code ? null : output
      },
    },
    {
      // The web build fetches heavy blobs on demand instead of embedding them in the initial
      // JavaScript: generation/forest/trace workers, the tree prompt model and baked bark
      // textures. The offline build drops this plugin and keeps every blob inline for file:// use.
      name: 'externalize-inline-assets',
      enforce: 'pre',
      async resolveId(source, importer, options) {
        const externalized = source.endsWith('?worker&inline')
          ? source.slice(0, -'&inline'.length)
          : source.endsWith('.bin?url&inline')
            ? source.slice(0, -'&inline'.length)
            : /\.(?:webp|png)\?inline$/.test(source)
              ? source.slice(0, -'?inline'.length)
              : null
        if (!externalized) return null
        const resolved = await this.resolve(externalized, importer, { ...options, skipSelf: true })
        if (!resolved) throw new Error(`Unable to resolve ${source} as an external asset`)
        return resolved
      },
      // Resolution in the bundler is native-first, so also rewrite the specifier text itself.
      transform(code) {
        if (
          !code.includes('?worker&inline') &&
          !code.includes('?url&inline') &&
          !code.includes('.webp?inline') &&
          !code.includes('.png?inline')
        )
          return null
        return code
          .replaceAll('?worker&inline', '?worker')
          .replaceAll('?url&inline', '?url')
          .replaceAll('.webp?inline', '.webp')
          .replaceAll('.png?inline', '.png')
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
