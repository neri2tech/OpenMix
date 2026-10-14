const { resolve } = require('node:path')
const { defineConfig, externalizeDepsPlugin } = require('electron-vite')
const react = require('@vitejs/plugin-react')

const SKIP_RENDERER = process.env.SKIP_RENDERER === '1'

module.exports = defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    resolve: {
      alias: {
        '@shared': resolve('src/shared'),
        '@engine': resolve('src/engine')
      }
    },
    build: {
      emptyOutDir: false,
      rollupOptions: {
        input: { index: resolve('src/main/index.ts') }
      }
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    resolve: {
      alias: {
        '@shared': resolve('src/shared')
      }
    },
    build: {
      emptyOutDir: false,
      rollupOptions: {
        input: { index: resolve('src/preload/index.ts') }
      }
    }
  },
  ...(SKIP_RENDERER
    ? {}
    : {
        renderer: {
          root: 'src/renderer',
          resolve: {
            alias: {
              '@shared': resolve('src/shared'),
              '@engine': resolve('src/engine'),
              '@renderer': resolve('src/renderer/src')
            }
          },
          plugins: [react()],
          build: {
            emptyOutDir: false,
            rollupOptions: {
              input: { index: resolve('src/renderer/index.html') }
            }
          }
        }
      })
})