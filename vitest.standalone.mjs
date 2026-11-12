import { resolve } from 'node:path'

// Standalone runner config: the project's vitest.config.ts imports
// `vitest/config`, which this environment cannot resolve from the project
// root (node_modules is not fully installed). Same aliases, no extra deps.
export default {
  resolve: {
    alias: {
      '@shared': resolve('src/shared'),
      '@engine': resolve('src/engine')
    }
  },
  test: {
    environment: 'node',
    include: ['tmp/sanity.test.ts'],
    reporters: ['default']
  }
}
