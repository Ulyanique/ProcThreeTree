// Build a self-contained edition for file:// use while the regular site build keeps assets external.
import config from './vite.config.js'

export default {
  ...config,
  build: {
    ...config.build,
    outDir: '../dist/offline',
    assetsInlineLimit: 100000,
  },
}
