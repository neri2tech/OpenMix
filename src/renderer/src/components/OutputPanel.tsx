import { useEffect, useState } from 'react'
import type { ProjectState } from '@shared/types'
import type { AppPaths, EncoderInfo } from '@shared/bridge'
import type { Action } from '../state/reducer'
import { useEngineStats, type Engine } from '../state/useEngine'
import { planRecorder, describeCodec } from '../media/recorder'

/** Output settings: destination, encoders, recording and stream configuration. */
export function OutputPanel({
  state,
  dispatch,
  engine
}: {
  state: ProjectState
  dispatch: React.Dispatch<Action>
  engine: Engine
}): React.JSX.Element {
  const [encoders, setEncoders] = useState<EncoderInfo | null>(null)
  const [paths, setPaths] = useState<AppPaths | null>(null)
  const [encoderError, setEncoderError] = useState<string | null>(null)
  const { stats } = useEngineStats(engine)

  useEffect(() => {
    void window.openmix
      .detectEncoders()
      .then((info) => {
        setEncoders(info)
        if (!info.ffmpegPath) {
          setEncoderError(
            'ffmpeg was not found, so recording and streaming are unavailable. Install it with "winget install Gyan.FFmpeg" and restart OpenMix.'
          )
        }
      })
      .catch((error: unknown) => setEncoderError(String(error)))
    void window.openmix
      .getAppPaths()
      .then(setPaths)
      .catch(() => undefined)
  }, [])

  const plan = planRecorder()
  const codec = describeCodec(plan)

  return (
    <div>
      <h3>Program output</h3>
      <div className="field">
        <label>Resolution</label>
        <select
          value={`${state.output.width}x${state.output.height}`}
          disabled={state.locked}
          onChange={(event) => {
            const [width, height] = event.target.value.split('x').map(Number)
            dispatch({ type: 'output/set', settings: { width: width!, height: height! } })
          }}
        >
          <option value="1920x1080">1920 × 1080 (1080p)</option>
          <option value="1280x720">1280 × 720 (720p)</option>
          <option value="960x540">960 × 540 (540p)</option>
          <option value="3840x2160">3840 × 2160 (4K)</option>
        </select>
      </div>
      <div className="field">
        <label>Frame rate</label>
        <select
          value={state.output.fps}
          disabled={state.locked}
          onChange={(event) =>
            dispatch({ type: 'output/set', settings: { fps: Number(event.target.value) } })
          }
        >
          <option value={30}>30 fps</option>
          <option value={50}>50 fps</option>
          <option value={60}>60 fps</option>
        </select>
      </div>
      <p className="hint">
        Output is capped by what the compositor can sustain. Watch the fps counter in the title bar:
        if it drops below the target, lower the resolution or reduce the number of simultaneous live
        inputs.
      </p>

      <h3>Encoder</h3>
      {encoderError && <div className="notice notice--error">{encoderError}</div>}
      {encoders && (
        <>
          <div className="field">
            <label>ffmpeg</label>
            <input readOnly value={encoders.ffmpegPath ?? 'not found'} />
          </div>
          <div className="field">
            <label>H.264 encoder</label>
            <input
              readOnly
              value={`${encoders.preferred}${encoders.hardware ? ' (hardware)' : ' (software)'}`}
            />
          </div>
          <p className="hint">
            Detected {encoders.available.length} encoders. {encoders.preferred} was selected
            {encoders.hardware
              ? ' — offloading encoding to the GPU keeps CPU free for compositing.'
              : ' — no hardware encoder was found, so encoding uses the CPU.'}
          </p>
        </>
      )}

      <div className="notice notice--info">
        <strong>MediaRecorder codec:</strong> {codec.mimeType}
        <div style={{ marginTop: 3 }}>{codec.note}</div>
      </div>

      <h3>Recording</h3>
      <div className="field">
        <label>Format</label>
        <select
          value={state.record.format}
          disabled={state.locked}
          onChange={(event) =>
            dispatch({
              type: 'record/set',
              settings: { format: event.target.value as 'mp4' | 'mkv' }
            })
          }
        >
          <option value="mp4">MP4 (widely compatible)</option>
          <option value="mkv">MKV (survives an abrupt stop)</option>
        </select>
      </div>
      <div className="field">
        <label>Quality</label>
        <select
          value={state.record.quality}
          disabled={state.locked}
          onChange={(event) =>
            dispatch({
              type: 'record/set',
              settings: { quality: event.target.value as 'high' | 'medium' | 'low' }
            })
          }
        >
          <option value="high">High</option>
          <option value="medium">Medium</option>
          <option value="low">Low</option>
        </select>
      </div>
      <div className="field field--stack">
        <label>Output folder</label>
        <div className="row" style={{ margin: 0 }}>
          <input
            readOnly
            value={state.record.outputPath || paths?.recordings || ''}
            placeholder="default recordings folder"
          />
          <button
            disabled={state.locked}
            onClick={async () => {
              const directory = await window.openmix.pickDirectory({
                title: 'Choose a recordings folder',
                defaultPath: paths?.recordings ?? ''
              })
              if (directory) {
                dispatch({ type: 'record/set', settings: { outputPath: directory } })
              }
            }}
          >
            Browse…
          </button>
        </div>
      </div>

      <h3>Streaming</h3>
      <div className="field field--stack">
        <label>Server URL (RTMP)</label>
        <input
          value={state.stream.url}
          disabled={state.locked}
          placeholder="rtmp://a.rtmp.youtube.com/live2"
          onChange={(event) =>
            dispatch({ type: 'stream/set', settings: { url: event.target.value } })
          }
        />
      </div>
      <div className="field field--stack">
        <label>Stream key</label>
        <input
          value={state.stream.streamKey}
          disabled={state.locked}
          placeholder="your-stream-key"
          onChange={(event) =>
            dispatch({ type: 'stream/set', settings: { streamKey: event.target.value } })
          }
        />
      </div>
      <div className="field">
        <label>Video bitrate</label>
        <div className="row" style={{ margin: 0 }}>
          <input
            type="number"
            min={500}
            max={40000}
            step={250}
            value={state.stream.videoBitrate}
            disabled={state.locked}
            onChange={(event) =>
              dispatch({
                type: 'stream/set',
                settings: { videoBitrate: Number(event.target.value) }
              })
            }
          />
          <span className="hint" style={{ margin: 0 }}>
            kbps
          </span>
        </div>
      </div>
      <div className="field">
        <label>Audio bitrate</label>
        <select
          value={state.stream.audioBitrate}
          disabled={state.locked}
          onChange={(event) =>
            dispatch({
              type: 'stream/set',
              settings: { audioBitrate: Number(event.target.value) }
            })
          }
        >
          <option value={96}>96 kbps</option>
          <option value={128}>128 kbps</option>
          <option value={160}>160 kbps</option>
          <option value={192}>192 kbps</option>
          <option value={320}>320 kbps</option>
        </select>
      </div>
      <p className="hint">
        Streaming uses RTMP over FLV. Use a local test sink (for example an RTMP server on
        localhost:1935) to verify a destination before going live with an audience.
      </p>

      <h3>Performance</h3>
      <p className="hint">
        Compositing {stats.fps.toFixed(1)} fps · {stats.lastFrameMs.toFixed(1)} ms per
        frame · {state.inputs.length} input(s).
      </p>
    </div>
  )
}
