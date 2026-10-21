/**
 * Media playback contract shared by the main process and the renderer.
 *
 * OpenMix plays files through the same `<video>` element the cameras use, so the
 * renderer only ever decodes what Chromium's media stack can. VLC solves the same
 * problem with a module chain — access → demux → decode → video output — where
 * every module can be swapped. OpenMix has that chain too; the modules just live
 * in different processes:
 *
 *   access   = the loopback media server (src/main/mediaServer.ts)
 *   demux    = ffmpeg, driven by the plan this module describes
 *   decode   = Chromium's media pipeline (H.264/VP8/VP9/AV1/AAC/Opus/…)
 *   output   = the WebGL2 compositor, uploading the element as a texture
 *
 * Anything Chromium cannot decode is remuxed or re-encoded up front by ffmpeg,
 * which is where VLC's own avcodec-based decoders come from as well.
 *
 * The `mediaId` fields below are opaque per-session handles: a random string that
 * names a file on the private loopback server (127.0.0.1 only, revoked when the
 * input closes). They are identifiers, never secrets.
 */

export type MediaStreamKind = 'video' | 'audio' | 'subtitle' | 'data' | 'attachment'

/** One elementary stream as reported by `ffmpeg -i`. */
export interface MediaStreamSummary {
  /** Absolute stream index inside the input (the `0:3` of `Stream #0:3`). */
  index: number
  kind: MediaStreamKind
  /** ffmpeg codec name (`h264`, `mpeg2video`, `ac3`, …). */
  codec: string
  profile?: string
  pixelFormat?: string
  width?: number
  height?: number
  frameRate?: number
  sampleRate?: number
  channels?: number
  channelLayout?: string
  bitrateKbps?: number
  language?: string
  title?: string
  /** Cover art / thumbnail stream, not programme picture. */
  attachedPicture: boolean
  interlaced: boolean
  isDefault: boolean
}

/** Everything the planner needs to know about a file. */
export interface MediaProbeInfo {
  /** Container names ffmpeg reports for this input, e.g. `['mov','mp4','m4a']`. */
  containers: string[]
  durationSeconds?: number
  bitrateKbps?: number
  streams: MediaStreamSummary[]
}

/**
 * How the file reaches the picture.
 *
 * - `direct`            served as-is; Chromium demuxes and decodes it
 * - `remux`             same codecs, different container (`-c copy`, lossless)
 * - `transcode-audio`   video copied, audio re-encoded (the "picture but no
 *                       sound" case: Chromium silently drops AC-3, DTS, WMA…)
 * - `transcode-video`   video re-encoded (mpeg2, mpeg4, VC-1, ProRes, Hi10P…)
 */
export type PlaybackMode = 'direct' | 'remux' | 'transcode-audio' | 'transcode-video'

export type TrackAction = 'copy' | 'transcode' | 'none'

/** Container the converted file is written into. */
export type TargetContainer = 'source' | 'mp4' | 'webm' | 'm4a'

export interface PlaybackPlan {
  mode: PlaybackMode
  videoAction: TrackAction
  audioAction: TrackAction
  target: TargetContainer
  videoCodec?: string
  audioCodec?: string
  videoEncoder?: string
  audioEncoder?: string
  /** Run yadif, the way VLC's deinterlace filter does. */
  deinterlace: boolean
  videoStreamIndex?: number
  audioStreamIndex?: number
  /**
   * Codecs that Chromium decodes on most machines but not all (HEVC, ALAC):
   * play them directly and fall back to a conversion when playback fails.
   */
  risky: boolean
  /** Operator-readable explanation, used in toasts and logs. */
  reasons: string[]
}

/** What the renderer needs to start playback. */
export interface MediaPreparation {
  /** Opaque handle for this prepared file on the loopback server. */
  mediaId: string
  /** URL to hand to the media element. */
  url: string
  mode: PlaybackMode
  /** The served file is a converted copy, not the operator's original. */
  converted: boolean
  /** Playback must wait for a conversion to finish first. */
  conversionRequired: boolean
  probe: MediaProbeInfo
  hasVideo: boolean
  hasAudio: boolean
  durationSeconds?: number
  width?: number
  height?: number
  /** Absolute path of the file being served (original or converted). */
  servedPath: string
  error?: string
}

export type MediaProgressPhase = 'planning' | 'converting' | 'ready' | 'failed' | 'cancelled'

export interface MediaProgressEvent {
  /** Handle of the prepared media this belongs to; absent before one exists. */
  mediaId?: string
  /** Absolute path of the operator's original file. */
  filePath: string
  phase: MediaProgressPhase
  /** 0..1, or 1 when the phase is terminal. */
  progress: number
  seconds?: number
  totalSeconds?: number
  speed?: string
  message: string
  mode?: PlaybackMode
}

/**
 * What a conversion job reports while it runs. The main process enriches this
 * into a {@link MediaProgressEvent} once it knows which handle is waiting on it.
 */
export interface MediaJobProgress {
  /** Cache identity of the artifact being produced. */
  key: string
  filePath: string
  phase: MediaProgressPhase
  progress: number
  seconds?: number
  totalSeconds?: number
  speed?: string
  message: string
  mode?: PlaybackMode
}

/** Audio channel handling for the converted file. */
export type DownmixMode = 'stereo' | 'preserve'
