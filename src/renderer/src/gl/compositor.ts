/**
 * WebGL2 compositor.
 *
 * One instance owns:
 *   - a texture atlas of registered sources (uploaded once per frame if dirty)
 *   - two offscreen framebuffers used as the "from"/"to" scene buffers
 *   - the layer program and the transition program
 *
 * Frame flow:  renderScene(from) → renderScene(to) → blend into the canvas.
 *
 * The canvas this targets is the program output canvas, so recording and
 * streaming pick it up with captureStream() with no extra copy.
 */

import {
  type CropEdges,
  type InputId,
  type Layer,
  type OutputSettings,
  type Rect,
  type Scene,
  type TransitionKind,
  type WipeDirection
} from '@shared/types'
import { blendFactors, hexToRgb, rectToClipSpace } from '@engine/geometry'
import { fitLayerUv } from '@engine/scene'
import { QUAD_POSITIONS, SHADERS } from './shaders'
import type { SourceRegistry, VideoSource } from './sources'

/** Real pixel size of a source, preferring the element's decoded dimensions. */
export function naturalSize(source: VideoSource): { width: number; height: number } {
  const el = source.element as
    | (HTMLVideoElement & HTMLImageElement & HTMLCanvasElement)
    | undefined
    | null
  const w = (el && (el.videoWidth || el.naturalWidth || el.width)) || source.width || 0
  const h = (el && (el.videoHeight || el.naturalHeight || el.height)) || source.height || 0
  return { width: w, height: h }
}

interface LayerProgram {
  program: WebGLProgram
  uniforms: {
    clip: WebGLUniformLocation | null
    uv: WebGLUniformLocation | null
    tex: WebGLUniformLocation | null
    opacity: WebGLUniformLocation | null
    adjust: WebGLUniformLocation | null
    key: WebGLUniformLocation | null
    keyColour: WebGLUniformLocation | null
    radius: WebGLUniformLocation | null
    size: WebGLUniformLocation | null
  }
}

interface TransitionProgram {
  program: WebGLProgram
  uniforms: {
    from: WebGLUniformLocation | null
    to: WebGLUniformLocation | null
    progress: WebGLUniformLocation | null
    dir: WebGLUniformLocation | null
    kind: WebGLUniformLocation | null
    feather: WebGLUniformLocation | null
  }
}

export interface CompositorStats {
  /** Frames drawn since the last stats reset. */
  frames: number
  /** Wall-clock ms of the last frame's GL work. */
  lastFrameMs: number
  /** Sources whose texture upload failed and are drawn as black. */
  failedInputs: InputId[]
}

export class Compositor {
  private readonly gl: WebGL2RenderingContext
  private layerProgram: LayerProgram | null = null
  private transitionProgram: TransitionProgram | null = null
  private readonly textures = new Map<InputId, WebGLTexture>()
  /** Highest source version already uploaded, per input. */
  private readonly uploadedVersion = new Map<InputId, number>()
  private readonly scenes: [WebGLFramebuffer | null, WebGLFramebuffer | null] = [null, null]
  private readonly sceneTextures: [WebGLTexture | null, WebGLTexture | null] = [null, null]
  private vao: WebGLVertexArrayObject | null = null
  private width = 0
  private height = 0
  private readonly stats: CompositorStats = { frames: 0, lastFrameMs: 0, failedInputs: [] }

  constructor(
    canvas: HTMLCanvasElement,
    private readonly registry: SourceRegistry,
    /**
     * Initial output size. The program output and preview monitors render at the
     * project resolution; per-input thumbnails use a small fixed size so a tile
     * costs almost nothing.
     */
    initialSize?: { width: number; height: number }
  ) {
    const gl = canvas.getContext('webgl2', {
      alpha: true,
      premultipliedAlpha: false,
      antialias: false,
      preserveDrawingBuffer: true,
      desynchronized: false
    })
    if (!gl) {
      throw new Error(
        'WebGL2 is unavailable. OpenMix needs a working GPU driver to composite video.'
      )
    }
    this.gl = gl
    if (initialSize) {
      canvas.width = initialSize.width
      canvas.height = initialSize.height
      this.width = initialSize.width
      this.height = initialSize.height
    }
    this.buildPrograms()
    this.buildGeometry()
    // Framebuffers can only be built once the output size is known. The program
    // and preview canvases learn their size from the first resize() call, so
    // building here unconditionally would request a 0x0 texture and fail.
    if (this.width > 0 && this.height > 0) this.rebuildSceneTargets()
  }

  /* ------------------------------------------------------------- lifecycle */

  private compile(type: number, source: string): WebGLShader {
    const shader = this.gl.createShader(type)
    if (!shader) throw new Error('could not create shader')
    this.gl.shaderSource(shader, source)
    this.gl.compileShader(shader)
    if (!this.gl.getShaderParameter(shader, this.gl.COMPILE_STATUS)) {
      const log = this.gl.getShaderInfoLog(shader) ?? 'unknown shader error'
      this.gl.deleteShader(shader)
      throw new Error(`compositor shader failed to compile: ${log}`)
    }
    return shader
  }

  private link(vertexSource: string, fragmentSource: string): WebGLProgram {
    const vertex = this.compile(this.gl.VERTEX_SHADER, vertexSource)
    const fragment = this.compile(this.gl.FRAGMENT_SHADER, fragmentSource)
    const program = this.gl.createProgram()
    if (!program) throw new Error('could not create program')
    this.gl.attachShader(program, vertex)
    this.gl.attachShader(program, fragment)
    this.gl.linkProgram(program)
    this.gl.deleteShader(vertex)
    this.gl.deleteShader(fragment)
    if (!this.gl.getProgramParameter(program, this.gl.LINK_STATUS)) {
      const log = this.gl.getProgramInfoLog(program) ?? 'unknown link error'
      throw new Error(`compositor program failed to link: ${log}`)
    }
    return program
  }

  private buildPrograms(): void {
    const layerProgram = this.link(SHADERS.layerVertex, SHADERS.layerFragment)
    this.layerProgram = {
      program: layerProgram,
      uniforms: {
        clip: this.gl.getUniformLocation(layerProgram, 'u_clip'),
        uv: this.gl.getUniformLocation(layerProgram, 'u_uv'),
        tex: this.gl.getUniformLocation(layerProgram, 'u_tex'),
        opacity: this.gl.getUniformLocation(layerProgram, 'u_opacity'),
        adjust: this.gl.getUniformLocation(layerProgram, 'u_adjust'),
        key: this.gl.getUniformLocation(layerProgram, 'u_key'),
        keyColour: this.gl.getUniformLocation(layerProgram, 'u_keyColour'),
        radius: this.gl.getUniformLocation(layerProgram, 'u_radius'),
        size: this.gl.getUniformLocation(layerProgram, 'u_size')
      }
    }

    const transitionProgram = this.link(
      SHADERS.transitionVertex,
      SHADERS.transitionFragment
    )
    this.transitionProgram = {
      program: transitionProgram,
      uniforms: {
        from: this.gl.getUniformLocation(transitionProgram, 'u_from'),
        to: this.gl.getUniformLocation(transitionProgram, 'u_to'),
        progress: this.gl.getUniformLocation(transitionProgram, 'u_progress'),
        dir: this.gl.getUniformLocation(transitionProgram, 'u_dir'),
        kind: this.gl.getUniformLocation(transitionProgram, 'u_kind'),
        feather: this.gl.getUniformLocation(transitionProgram, 'u_feather')
      }
    }
  }

  private buildGeometry(): void {
    const vao = this.gl.createVertexArray()
    if (!vao) throw new Error('could not create vertex array')
    this.gl.bindVertexArray(vao)
    const buffer = this.gl.createBuffer()
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, buffer)
    this.gl.bufferData(this.gl.ARRAY_BUFFER, QUAD_POSITIONS, this.gl.STATIC_DRAW)
    this.gl.enableVertexAttribArray(0)
    this.gl.vertexAttribPointer(0, 2, this.gl.FLOAT, false, 0, 0)
    this.gl.bindVertexArray(null)
    this.vao = vao
  }

  /** Resize the output. Returns true when the size actually changed. */
  resize(settings: OutputSettings): boolean {
    if (this.width === settings.width && this.height === settings.height) return false
    this.width = settings.width
    this.height = settings.height
    const canvas = this.gl.canvas as HTMLCanvasElement
    canvas.width = settings.width
    canvas.height = settings.height
    this.rebuildSceneTargets()
    return true
  }

  private rebuildSceneTargets(): void {
    for (let i = 0; i < 2; i++) {
      if (this.sceneTextures[i]) this.gl.deleteTexture(this.sceneTextures[i])
      if (this.scenes[i]) this.gl.deleteFramebuffer(this.scenes[i])
      this.sceneTextures[i] = null
      this.scenes[i] = null
    }
    for (let i = 0; i < 2; i++) {
      const texture = this.gl.createTexture()
      this.gl.bindTexture(this.gl.TEXTURE_2D, texture)
      this.gl.texImage2D(
        this.gl.TEXTURE_2D,
        0,
        this.gl.RGBA,
        this.width,
        this.height,
        0,
        this.gl.RGBA,
        this.gl.UNSIGNED_BYTE,
        null
      )
      applyClampFiltering(this.gl)
      const framebuffer = this.gl.createFramebuffer()
      this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, framebuffer)
      this.gl.framebufferTexture2D(
        this.gl.FRAMEBUFFER,
        this.gl.COLOR_ATTACHMENT0,
        this.gl.TEXTURE_2D,
        texture,
        0
      )
      const status = this.gl.checkFramebufferStatus(this.gl.FRAMEBUFFER)
      this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null)
      if (status !== this.gl.FRAMEBUFFER_COMPLETE) {
        throw new Error(`compositor framebuffer incomplete (status ${status})`)
      }
      this.sceneTextures[i] = texture
      this.scenes[i] = framebuffer
    }
  }

  /* ---------------------------------------------------------------- upload */

  private textureFor(inputId: InputId): WebGLTexture {
    const existing = this.textures.get(inputId)
    if (existing) return existing
    const texture = this.gl.createTexture()
    if (!texture) throw new Error('could not create source texture')
    this.gl.bindTexture(this.gl.TEXTURE_2D, texture)
    // 1x1 black placeholder until the real frame arrives.
    this.gl.texImage2D(
      this.gl.TEXTURE_2D,
      0,
      this.gl.RGBA,
      1,
      1,
      0,
      this.gl.RGBA,
      this.gl.UNSIGNED_BYTE,
      new Uint8Array([0, 0, 0, 255])
    )
    applyClampFiltering(this.gl)
    this.textures.set(inputId, texture)
    return texture
  }

  /**
   * Push the current frame of every changed source into its texture. Called once
   * per frame before any scene is drawn, so a source shared by several scenes is
   * uploaded exactly once per transition frame.
   *
   * Version bookkeeping is per-compositor: the preview monitor and the program
   * output each keep their own textures and must both upload a new frame.
   */
  private uploadSources(neededInputIds?: Set<InputId>): void {
    this.stats.failedInputs = []
    this.registry.forEachSource((entry) => {
      if (neededInputIds && !neededInputIds.has(entry.inputId)) return
      const texture = this.textureFor(entry.inputId)
      const version = entry.source.version
      if (this.uploadedVersion.get(entry.inputId) === version) return
      if (!entry.source.element) {
        // Failed acquisition: leave the placeholder in place but stop retrying.
        this.uploadedVersion.set(entry.inputId, version)
        return
      }
      this.gl.bindTexture(this.gl.TEXTURE_2D, texture)
      try {
        this.gl.texImage2D(
          this.gl.TEXTURE_2D,
          0,
          this.gl.RGBA,
          this.gl.RGBA,
          this.gl.UNSIGNED_BYTE,
          entry.source.element
        )
        // Only record success, so a transient failure is retried next frame.
        this.uploadedVersion.set(entry.inputId, version)
      } catch {
        this.stats.failedInputs.push(entry.inputId)
      }
    })
  }

  /* --------------------------------------------------------------- drawing */

  private drawLayers(scene: Scene, target: WebGLFramebuffer | null): void {
    const program = this.layerProgram
    if (!program) return

    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, target)
    this.gl.viewport(0, 0, this.width, this.height)
    this.gl.clearColor(0, 0, 0, 0)
    this.gl.clear(this.gl.COLOR_BUFFER_BIT)
    this.gl.disable(this.gl.DEPTH_TEST)
    this.gl.enable(this.gl.BLEND)
    this.gl.useProgram(program.program)
    this.gl.bindVertexArray(this.vao)

    // Uniform sampler bindings are stable for the whole scene.
    this.gl.activeTexture(this.gl.TEXTURE0)
    this.gl.uniform1i(program.uniforms.tex, 0)

    for (const layer of scene.layers) {
      if (!layer.visible || layer.opacity <= 0) continue
      this.drawLayer(program, layer)
    }

    this.gl.bindVertexArray(null)
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null)
  }

  private drawLayer(program: LayerProgram, layer: Layer): void {
    // Look the source up by id instead of scanning a fresh copy of the whole
    // registry: this runs once per layer per frame per output.
    const source = this.registry.get(layer.inputId)
    if (!source) return

    const texture = this.textureFor(layer.inputId)
    this.gl.bindTexture(this.gl.TEXTURE_2D, texture)

    const boxW = layer.rect.width * this.width
    const boxH = layer.rect.height * this.height
    const size = naturalSize(source)
    const fitted = fitLayerUv(layer.crop, layer.rect, layer.fit, size.width, size.height, boxW, boxH)

    const clip = rectToClipSpace(fitted.rect)
    this.gl.uniform4f(program.uniforms.clip, clip.x, clip.y, clip.width, clip.height)

    const uv = fitted.uv
    this.gl.uniform4f(program.uniforms.uv, uv.u0, uv.v0, uv.u1, uv.v1)

    this.gl.uniform1f(program.uniforms.opacity, layer.opacity)

    const a = layer.adjust
    this.gl.uniform4f(program.uniforms.adjust, a.brightness, a.contrast, a.saturation, a.hue)

    const key = layer.chromaKey
    this.gl.uniform4f(
      program.uniforms.key,
      key.enabled ? 1 : 0,
      key.tolerance,
      key.softness,
      key.spill
    )
    const rgb = hexToRgb(key.keyColour)
    this.gl.uniform3f(program.uniforms.keyColour, rgb.r, rgb.g, rgb.b)

    const widthPx = fitted.rect.width * this.width
    const heightPx = fitted.rect.height * this.height
    const maxRadius = Math.min(widthPx, heightPx) / 2
    const radius = Math.max(0, Math.min(layer.borderRadius ?? 0, maxRadius))
    this.gl.uniform1f(program.uniforms.radius, radius)
    this.gl.uniform2f(program.uniforms.size, widthPx, heightPx)

    const factors = blendFactors(layer.blend)
    this.gl.blendFunc(resolveBlendFactor(this.gl, factors.src), resolveBlendFactor(this.gl, factors.dst))

    this.gl.drawArrays(this.gl.TRIANGLE_STRIP, 0, 4)
  }

  /**
   * Render one frame: both transition sides, the blend onto the canvas, then any
   * overlay channels on top.
   *
   * `from` and `to` are usually the same scene when no transition is running.
   * Overlays are drawn after the blend so they sit above the switched picture,
   * exactly as vMix's overlay channels do.
   */
  render(
    from: Scene | undefined,
    to: Scene | undefined,
    transition: {
      kind: TransitionKind
      direction: WipeDirection
      progress: number
    } | null,
    ftbLevel: number,
    overlayLayers: Layer[] = []
  ): void {
    const started = performance.now()
    const hasTargets = this.scenes[0] !== null && this.scenes[1] !== null
    if (!hasTargets) {
      this.rebuildSceneTargets()
    }

    const fromScene = from ?? emptyScene()
    const toScene = to ?? fromScene
    const transitioning = Boolean(transition && transition.progress < 1)

    // Collect ONLY the sources that are actually visible in this render pass.
    // Inputs not currently on air skip texture upload completely!
    const needed = new Set<InputId>()
    if (fromScene) {
      for (const layer of fromScene.layers) {
        if (layer.visible && layer.opacity > 0) needed.add(layer.inputId)
      }
    }
    if (transitioning && toScene) {
      for (const layer of toScene.layers) {
        if (layer.visible && layer.opacity > 0) needed.add(layer.inputId)
      }
    }
    for (const layer of overlayLayers) {
      if (layer.visible && layer.opacity > 0) needed.add(layer.inputId)
    }

    this.uploadSources(needed)
    if (transitioning) {
      if (transition!.kind === 'merge') {
        const mergedScene = interpolateMergeScene(fromScene, toScene, transition!.progress)
        this.drawLayers(mergedScene, this.scenes[0])
        this.presentSingle(this.scenes[0], ftbLevel)
      } else {
        this.drawLayers(fromScene, this.scenes[0])
        this.drawLayers(toScene, this.scenes[1])
        this.blendTransition(transition!, ftbLevel)
      }
    } else {
      this.drawLayers(fromScene, this.scenes[0])
      this.presentSingle(this.scenes[0], ftbLevel)
    }

    if (overlayLayers.length > 0) {
      this.drawOverlays(overlayLayers)
    }

    this.stats.frames += 1
    this.stats.lastFrameMs = performance.now() - started
  }

  /** Draw overlay layers straight onto the output canvas, above the program. */
  private drawOverlays(layers: Layer[]): void {
    const program = this.layerProgram
    if (!program) return
    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null)
    this.gl.viewport(0, 0, this.width, this.height)
    this.gl.useProgram(program.program)
    this.gl.bindVertexArray(this.vao)
    this.gl.enable(this.gl.BLEND)
    this.gl.activeTexture(this.gl.TEXTURE0)
    this.gl.uniform1i(program.uniforms.tex, 0)
    for (const layer of layers) {
      if (!layer.visible || layer.opacity <= 0) continue
      this.drawLayer(program, layer)
    }
    this.gl.bindVertexArray(null)
  }

  /** Draw one scene buffer straight to the canvas, applying fade-to-black. */
  private presentSingle(target: WebGLFramebuffer | null, ftbLevel: number): void {
    const transitionProgram = this.transitionProgram
    if (!transitionProgram) return
    const index = target === this.scenes[1] ? 1 : 0
    const texture = this.sceneTextures[index]
    if (!texture) return

    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null)
    this.gl.viewport(0, 0, this.width, this.height)
    this.gl.clearColor(0, 0, 0, 1)
    this.gl.clear(this.gl.COLOR_BUFFER_BIT)
    this.gl.useProgram(transitionProgram.program)
    this.gl.bindVertexArray(this.vao)
    this.gl.disable(this.gl.BLEND)

    this.gl.activeTexture(this.gl.TEXTURE0)
    this.gl.bindTexture(this.gl.TEXTURE_2D, texture)
    this.gl.uniform1i(transitionProgram.uniforms.from, 0)

    this.gl.activeTexture(this.gl.TEXTURE1)
    this.gl.bindTexture(this.gl.TEXTURE_2D, texture)
    this.gl.uniform1i(transitionProgram.uniforms.to, 1)

    this.gl.uniform1f(transitionProgram.uniforms.progress, 0)
    this.gl.uniform2f(transitionProgram.uniforms.dir, 1, 0)
    this.gl.uniform1i(transitionProgram.uniforms.kind, 0)
    this.gl.uniform1f(transitionProgram.uniforms.feather, 0.002)

    this.gl.drawArrays(this.gl.TRIANGLE_STRIP, 0, 4)
    this.gl.bindVertexArray(null)

    if (ftbLevel < 1) {
      this.drawBlackVeil(ftbLevel)
    }
  }

  private blendTransition(
    transition: { kind: TransitionKind; direction: WipeDirection; progress: number },
    ftbLevel: number
  ): void {
    const program = this.transitionProgram
    const fromTexture = this.sceneTextures[0]
    const toTexture = this.sceneTextures[1]
    if (!program || !fromTexture || !toTexture) return

    this.gl.bindFramebuffer(this.gl.FRAMEBUFFER, null)
    this.gl.viewport(0, 0, this.width, this.height)
    this.gl.clearColor(0, 0, 0, 1)
    this.gl.clear(this.gl.COLOR_BUFFER_BIT)
    this.gl.useProgram(program.program)
    this.gl.bindVertexArray(this.vao)
    this.gl.disable(this.gl.BLEND)

    this.gl.activeTexture(this.gl.TEXTURE0)
    this.gl.bindTexture(this.gl.TEXTURE_2D, fromTexture)
    this.gl.uniform1i(program.uniforms.from, 0)

    this.gl.activeTexture(this.gl.TEXTURE1)
    this.gl.bindTexture(this.gl.TEXTURE_2D, toTexture)
    this.gl.uniform1i(program.uniforms.to, 1)

    this.gl.uniform1f(program.uniforms.progress, transition.progress)
    this.gl.uniform1i(program.uniforms.kind, transitionKindCode(transition.kind))

    // Direction vector in the shader's texture space, where y grows downward.
    const dir = directionToVec(transition.direction)
    this.gl.uniform2f(program.uniforms.dir, dir.x, dir.y)
    // Feather scales with resolution so the wipe edge looks the same at any size.
    this.gl.uniform1f(program.uniforms.feather, Math.max(0.001, 2 / this.height))

    this.gl.drawArrays(this.gl.TRIANGLE_STRIP, 0, 4)
    this.gl.bindVertexArray(null)

    if (ftbLevel < 1) this.drawBlackVeil(ftbLevel)
  }

  /**
   * Fade to black is drawn as a black quad of the given opacity over the output.
   * Compositing the veil rather than clearing means it works identically for
   * every transition kind.
   */
  private drawBlackVeil(ftbLevel: number): void {
    const program = this.layerProgram
    if (!program) return
    this.gl.useProgram(program.program)
    this.gl.bindVertexArray(this.vao)
    this.gl.enable(this.gl.BLEND)
    this.gl.blendFunc(this.gl.SRC_ALPHA, this.gl.ONE_MINUS_SRC_ALPHA)

    this.gl.uniform4f(program.uniforms.clip, -1, -1, 2, 2)
    this.gl.uniform4f(program.uniforms.uv, 0, 0, 1, 1)
    this.gl.uniform1f(program.uniforms.opacity, 1 - ftbLevel)
    this.gl.uniform4f(program.uniforms.adjust, 1, 1, 1, 0)
    this.gl.uniform4f(program.uniforms.key, 0, 0, 0, 0)
    this.gl.uniform3f(program.uniforms.keyColour, 0, 0, 0)

    // A 1x1 black texture, created on demand.
    this.gl.activeTexture(this.gl.TEXTURE0)
    this.gl.bindTexture(this.gl.TEXTURE_2D, this.blackTexture())
    this.gl.uniform1i(program.uniforms.tex, 0)

    this.gl.drawArrays(this.gl.TRIANGLE_STRIP, 0, 4)
    this.gl.bindVertexArray(null)
  }

  private black: WebGLTexture | null = null

  private blackTexture(): WebGLTexture {
    if (this.black) return this.black
    const texture = this.gl.createTexture()
    if (!texture) throw new Error('could not create black texture')
    this.gl.bindTexture(this.gl.TEXTURE_2D, texture)
    this.gl.texImage2D(
      this.gl.TEXTURE_2D,
      0,
      this.gl.RGBA,
      1,
      1,
      0,
      this.gl.RGBA,
      this.gl.UNSIGNED_BYTE,
      new Uint8Array([0, 0, 0, 255])
    )
    applyClampFiltering(this.gl)
    this.black = texture
    return texture
  }

  /* ----------------------------------------------------------------- stats */

  getStats(): CompositorStats {
    return { ...this.stats, failedInputs: [...this.stats.failedInputs] }
  }

  dispose(): void {
    for (const texture of this.textures.values()) this.gl.deleteTexture(texture)
    this.textures.clear()
    this.uploadedVersion.clear()
    if (this.black) this.gl.deleteTexture(this.black)
    if (this.vao) this.gl.deleteVertexArray(this.vao)
    for (let i = 0; i < 2; i++) {
      if (this.sceneTextures[i]) this.gl.deleteTexture(this.sceneTextures[i])
      if (this.scenes[i]) this.gl.deleteFramebuffer(this.scenes[i])
    }
    if (this.layerProgram) this.gl.deleteProgram(this.layerProgram.program)
    if (this.transitionProgram) this.gl.deleteProgram(this.transitionProgram.program)
  }
}

function applyClampFiltering(gl: WebGL2RenderingContext): void {
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
}

function resolveBlendFactor(
  gl: WebGL2RenderingContext,
  name: string
): number {
  switch (name) {
    case 'srcAlpha':
      return gl.SRC_ALPHA
    case 'oneMinusSrcAlpha':
      return gl.ONE_MINUS_SRC_ALPHA
    case 'one':
      return gl.ONE
    case 'dstColor':
      return gl.DST_COLOR
    case 'oneMinusSrcColor':
      return gl.ONE_MINUS_SRC_COLOR
    default:
      return gl.ONE
  }
}

function transitionKindCode(kind: TransitionKind): number {
  switch (kind) {
    case 'fade':
    case 'cut':
    case 'merge':
      return 0
    case 'wipe':
      return 1
    case 'slide':
      return 2
    case 'zoom':
      return 3
    case 'crosszoom':
      return 4
    case 'fly':
      return 5
    case 'flyrotate':
      return 6
    case 'cube':
    case 'cubezoom':
      return 7
    case 'verticalwipe':
      return 8
    case 'verticalslide':
      return 9
    case 'wiperiverse':
      return 10
    case 'slidereverse':
      return 11
  }
}

/**
 * Merge Transition: Interpolates layers that exist in both scenes (smoothly moving,
 * zooming, cropping, and grading them), while smoothly crossfading non-shared layers.
 * Guarantees a seamless fade/morph in between two inputs, never cut or slide.
 */
function interpolateMergeScene(fromScene: Scene, toScene: Scene, progress: number): Scene {
  const p = Math.max(0, Math.min(1, progress))
  const mergedLayers: Layer[] = []
  const toLayerByInput = new Map(toScene.layers.map((l) => [l.inputId, l]))
  const visitedInputs = new Set<string>()

  for (const fromLayer of fromScene.layers) {
    visitedInputs.add(fromLayer.inputId)
    const toLayer = toLayerByInput.get(fromLayer.inputId)
    if (toLayer) {
      mergedLayers.push({
        ...fromLayer,
        id: `merge_${fromLayer.id}`,
        rect: {
          x: fromLayer.rect.x + (toLayer.rect.x - fromLayer.rect.x) * p,
          y: fromLayer.rect.y + (toLayer.rect.y - fromLayer.rect.y) * p,
          width: fromLayer.rect.width + (toLayer.rect.width - fromLayer.rect.width) * p,
          height: fromLayer.rect.height + (toLayer.rect.height - fromLayer.rect.height) * p
        },
        crop: {
          top: fromLayer.crop.top + (toLayer.crop.top - fromLayer.crop.top) * p,
          right: fromLayer.crop.right + (toLayer.crop.right - fromLayer.crop.right) * p,
          bottom: fromLayer.crop.bottom + (toLayer.crop.bottom - fromLayer.crop.bottom) * p,
          left: fromLayer.crop.left + (toLayer.crop.left - fromLayer.crop.left) * p
        },
        opacity: fromLayer.opacity + (toLayer.opacity - fromLayer.opacity) * p,
        adjust: {
          brightness: fromLayer.adjust.brightness + (toLayer.adjust.brightness - fromLayer.adjust.brightness) * p,
          contrast: fromLayer.adjust.contrast + (toLayer.adjust.contrast - fromLayer.adjust.contrast) * p,
          saturation: fromLayer.adjust.saturation + (toLayer.adjust.saturation - fromLayer.adjust.saturation) * p,
          hue: fromLayer.adjust.hue + (toLayer.adjust.hue - fromLayer.adjust.hue) * p
        },
        borderRadius: (fromLayer.borderRadius ?? 0) + ((toLayer.borderRadius ?? 0) - (fromLayer.borderRadius ?? 0)) * p
      })
    } else {
      mergedLayers.push({
        ...fromLayer,
        id: `merge_out_${fromLayer.id}`,
        opacity: fromLayer.opacity * (1 - p)
      })
    }
  }

  for (const toLayer of toScene.layers) {
    if (!visitedInputs.has(toLayer.inputId)) {
      mergedLayers.push({
        ...toLayer,
        id: `merge_in_${toLayer.id}`,
        opacity: toLayer.opacity * p
      })
    }
  }

  return {
    id: `merge_${fromScene.id}_${toScene.id}`,
    name: 'Merge Transition',
    layers: mergedLayers
  }
}

function directionToVec(direction: WipeDirection): { x: number; y: number } {
  switch (direction) {
    case 'left':
      return { x: -1, y: 0 }
    case 'right':
      return { x: 1, y: 0 }
    case 'up':
      return { x: 0, y: -1 }
    case 'down':
      return { x: 0, y: 1 }
  }
}

function emptyScene(): Scene {
  return { id: 'sc_empty', name: 'Empty', layers: [] }
}

/** Export for tests and for the layer inspector UI. */
export type { Layer, Rect, CropEdges }
