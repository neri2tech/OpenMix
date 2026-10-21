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
    outDir: process.env.OPENMIX_BUILD_DIR ? resolve(process.env.OPENMIX_BUILD_DIR, 'renderer') : resolve('out/renderer'),
    emptyOutDir: true,
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      input: { index: resolve('src/renderer/index.html') },
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('react') || id.includes('react-dom')) {
              return 'vendor-react'
            }
            if (id.includes('@untitledui-icons')) {
              return 'vendor-icons'
            }
            return 'vendor'
          }
        }
      }
    }
  }
}