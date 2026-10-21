import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'
import { execSync } from 'node:child_process'

const root = path.resolve('.')
const distDir = path.join(root, 'node_modules/electron/dist')
const buildDir = path.join(os.homedir(), 'openmix-build')
// CFA-safe directory outside Documents
const releaseRoot = 'C:/OpenMix/release'
const appDir = path.join(releaseRoot, 'OpenMix-win32-x64')
const resourcesApp = path.join(appDir, 'resources/app')

console.log('[Packager] Preparing release directory in ' + releaseRoot + '...')
fs.mkdirSync(releaseRoot, { recursive: true })

if (fs.existsSync(appDir)) {
  fs.rmSync(appDir, { recursive: true, force: true })
}
fs.mkdirSync(appDir, { recursive: true })

console.log('[Packager] Copying Electron runtime...')
fs.cpSync(distDir, appDir, { recursive: true })

// Rename electron.exe to OpenMix.exe
const origExe = path.join(appDir, 'electron.exe')
const targetExe = path.join(appDir, 'OpenMix.exe')
if (fs.existsSync(origExe)) {
  fs.renameSync(origExe, targetExe)
}

console.log('[Packager] Assembling app bundle in resources/app...')
fs.mkdirSync(resourcesApp, { recursive: true })

// 1. package.json
fs.copyFileSync(path.join(root, 'package.json'), path.join(resourcesApp, 'package.json'))

// 2. tools/entry.cjs
fs.mkdirSync(path.join(resourcesApp, 'tools'), { recursive: true })
fs.copyFileSync(path.join(root, 'tools/entry.cjs'), path.join(resourcesApp, 'tools/entry.cjs'))

// 3. out (from openmix-build)
console.log('[Packager] Copying compiled assets...')
fs.cpSync(buildDir, path.join(resourcesApp, 'out'), { recursive: true })

// 4. public assets
if (fs.existsSync(path.join(root, 'src/renderer/public'))) {
  fs.cpSync(path.join(root, 'src/renderer/public'), path.join(resourcesApp, 'src/renderer/public'), { recursive: true })
}

// 5. minimal runtime dependencies
const untitledui = path.join(root, 'node_modules/@untitledui-icons')
if (fs.existsSync(untitledui)) {
  fs.mkdirSync(path.join(resourcesApp, 'node_modules/@untitledui-icons'), { recursive: true })
  fs.cpSync(untitledui, path.join(resourcesApp, 'node_modules/@untitledui-icons'), { recursive: true })
}

console.log('[Packager] Creating OpenMix-0.1.0-win.zip...')
const zipOutput = path.join(releaseRoot, 'OpenMix-0.1.0-win.zip')
if (fs.existsSync(zipOutput)) {
  fs.rmSync(zipOutput, { force: true })
}

// Use powershell Compress-Archive
execSync(`powershell -NoProfile -Command "Compress-Archive -Path '${appDir}\\*' -DestinationPath '${zipOutput}' -CompressionLevel Optimal"`, {
  stdio: 'inherit'
})

console.log('[Packager] Calculating SHA-256 checksum...')
const fileBuffer = fs.readFileSync(zipOutput)
const hashSum = crypto.createHash('sha256')
hashSum.update(fileBuffer)
const hex = hashSum.digest('hex')
console.log(`[Packager] SHA256 (OpenMix-0.1.0-win.zip): ${hex}`)

fs.writeFileSync(path.join(releaseRoot, 'SHA256SUMS.txt'), `${hex}  OpenMix-0.1.0-win.zip\n`)

console.log('[Packager] Portable Windows release completed successfully at: ' + zipOutput)
