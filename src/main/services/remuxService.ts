/**
 * Lossless Auto-Remux Service.
 *
 * Provides instantaneous stream-copy remuxing (-c copy) from crash-resilient
 * formats (MKV, fragmented MP4, MPEG-TS) into standard faststart MP4 for NLEs
 * (Premiere Pro, DaVinci Resolve, Final Cut Pro) without re-encoding video/audio.
 */

import { spawn } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import { extname, resolve } from 'node:path'
import { logger } from './logger'
import { findFfmpeg } from '../ffmpeg'

export interface RemuxResult {
  ok: boolean
  path?: string
  durationMs?: number
  error?: string
}

/** Build pure FFmpeg command-line arguments for lossless remuxing. */
export function buildRemuxArgs(inputPath: string, outputPath: string): string[] {
  return [
    '-hide_banner',
    '-loglevel',
    'error',
    '-y',
    '-i',
    inputPath,
    '-c',
    'copy',
    '-movflags',
    '+faststart',
    outputPath
  ]
}

/** Generate a target MP4 path from a source path if not explicitly provided. */
export function resolveRemuxTarget(inputPath: string, outputPath?: string): string {
  if (outputPath && outputPath.trim().length > 0) {
    return resolve(outputPath.trim())
  }
  const clean = resolve(inputPath.trim())
  const ext = extname(clean)
  if (ext.toLowerCase() === '.mp4') {
    return `${clean.slice(0, clean.length - ext.length)}_faststart.mp4`
  }
  return `${clean.slice(0, clean.length - ext.length)}.mp4`
}

/** Losslessly remux a completed recording into a standard MP4 file. */
export async function remuxToMp4(
  inputPath: string,
  outputPath?: string,
  ffmpegBinary?: string
): Promise<RemuxResult> {
  const startTime = Date.now()
  if (!inputPath || !existsSync(inputPath)) {
    return { ok: false, error: `Input recording file not found: "${inputPath}"` }
  }

  const binary = ffmpegBinary ?? (await findFfmpeg())
  if (!binary) {
    return { ok: false, error: 'FFmpeg binary not resolved for remuxing.' }
  }

  const target = resolveRemuxTarget(inputPath, outputPath)
  const args = buildRemuxArgs(inputPath, target)

  logger.info('Remux', `Starting auto-remux: "${inputPath}" -> "${target}"`)

  return new Promise<RemuxResult>((resolvePromise) => {
    try {
      const child = spawn(binary, args, { stdio: ['ignore', 'pipe', 'pipe'] })
      const stderrChunks: string[] = []

      child.stderr.on('data', (chunk: Buffer) => {
        stderrChunks.push(chunk.toString('utf8'))
      })

      child.on('error', (err) => {
        const errorMsg = `FFmpeg remux process error: ${err.message}`
        logger.error('Remux', errorMsg)
        resolvePromise({ ok: false, error: errorMsg })
      })

      child.on('close', (code) => {
        const elapsed = Date.now() - startTime
        if (code === 0 && existsSync(target) && statSync(target).size > 0) {
          logger.info('Remux', `Completed auto-remux in ${elapsed}ms -> "${target}" (${statSync(target).size} bytes)`)
          resolvePromise({
            ok: true,
            path: target,
            durationMs: elapsed
          })
        } else {
          const errDetail = stderrChunks.join('').trim() || `Exit code ${code}`
          logger.error('Remux', `Remux failed (${errDetail})`)
          resolvePromise({
            ok: false,
            error: `Remux failed: ${errDetail}`
          })
        }
      })
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err)
      logger.error('Remux', `Failed to spawn remuxer: ${errorMsg}`)
      resolvePromise({ ok: false, error: errorMsg })
    }
  })
}
