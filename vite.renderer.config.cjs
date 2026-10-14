const { resolve } = require('node:path')
const react = require('@vitejs/plugin-react')

module.exports = {
  root: 'src/renderer',
  /**
   * The main process loads this build with `loadFile(...)`, i.e. over the
   * `file://` protocol. Vite's default base of '/' would emit absolute
   * `/assets/...` URLs, which `file://` resolves to `file:///C:/assets/...` —
   * the script never loads and the window renders blank. A relative base keeps
   * the emitted URLs next to index.html wherever the app is built.
   */
  base: './',
  resolve: {
    alias: {
      '@shared': resolve('src/shared'),
      '@engine': resolve('src/engine'),
      '@renderer': resolve('src/renderer/src')
    }
  },
  plugins: [react()],
  build: {
    outDir: 'C:/Users/NNE-TECH/openmix-build/renderer',
    emptyOutDir: true,
    rollupOptions: {
      input: { index: resolve('src/renderer/index.html') }
    }
  }
}