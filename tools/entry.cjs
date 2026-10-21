const path = require('node:path')
const os = require('node:os')
const fs = require('node:fs')

const candidates = [
  path.join(__dirname, '../out/main/index.js'),
  path.join(__dirname, 'main/index.js'),
  process.env.OPENMIX_BUILD_DIR ? path.join(process.env.OPENMIX_BUILD_DIR, 'main/index.js') : null,
  path.join(os.homedir(), 'openmix-build/main/index.js')
].filter(Boolean)

const target = candidates.find((c) => fs.existsSync(c))
if (!target) {
  console.error(`[OpenMix] Build output not found. Looked in:`, candidates)
  process.exit(1)
}
require(target)
