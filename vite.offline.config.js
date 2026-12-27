// Build a self-contained edition for file:// use while the regular site build keeps assets external.
import config from './vite.config.js'

export default {
  ...config,
  plugins: (config.plugins ?? []).filter((plugin) => plugin.name !== 'externalize-inline-assets'),
  build: {
    ...config.build,
    outDir: '../dist/offline',
    assetsInlineLimit: 100000,
    // Without the externalization plugin, workers, the prompt model and textures stay inline,
    // and codeSplitting: false inlines dynamic imports (lazy engine templates) into the single
    // chunk that editor/standalone.js embeds into dist/TreeGen.html.
    rolldownOptions: { output: { codeSplitting: false } },
  },
}
