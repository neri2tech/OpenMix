import http from 'node:http'
import { networkInterfaces } from 'node:os'

export interface WebControllerState {
  programSceneId: string
  previewSceneId: string
  programInputId: string | null
  previewInputId: string | null
  ftb: boolean
  inputs: Array<{
    id: string
    name: string
    kind: string
    isProgram: boolean
    isPreview: boolean
    audioMuted?: boolean
  }>
  overlays: Array<{ channel: number; inputId: string | null }>
  recording: boolean
  streaming: boolean
}

export type WebActionCallback = (action: string, payload?: Record<string, unknown>) => void

export class WebControllerServer {
  private server: http.Server | null = null
  private port = 8088
  private latestState: WebControllerState = {
    programSceneId: '',
    previewSceneId: '',
    programInputId: null,
    previewInputId: null,
    ftb: false,
    inputs: [],
    overlays: [],
    recording: false,
    streaming: false
  }

  constructor(private readonly onAction: WebActionCallback) {}

  public getAddresses(): string[] {
    const list: string[] = ['http://localhost:' + this.port]
    const nets = networkInterfaces()
    for (const name of Object.keys(nets)) {
      const iface = nets[name]
      if (!iface) continue
      for (const net of iface) {
        if (net.family === 'IPv4' && !net.internal) {
          list.push(`http://${net.address}:${this.port}`)
        }
      }
    }
    return list
  }

  public getStatus(): { enabled: boolean; port: number; addresses: string[]; url: string } {
    const addresses = this.getAddresses()
    return {
      enabled: Boolean(this.server && this.server.listening),
      port: this.port,
      addresses,
      url: addresses[1] ?? addresses[0]
    }
  }

  public updateState(state: Partial<WebControllerState>): void {
    this.latestState = { ...this.latestState, ...state }
  }

  /**
   * Stop listening.
   *
   * `start()` restarts on a new port by stopping first, and shutdown calls this,
   * but the method was never defined — the class only ever had a `server` handle
   * to close, so both call sites were dead code.
   */
  public stop(): Promise<void> {
    const server = this.server
    this.server = null
    if (!server) return Promise.resolve()
    return new Promise((resolve) => server.close(() => resolve()))
  }

  public async start(port = 8088): Promise<void> {
    this.port = port
    // Wait for the old listener to close before binding again, or a restart on
    // the same port races the socket it just released (EADDRINUSE).
    if (this.server) await this.stop()
    return new Promise((resolve, reject) => {
      const server = http.createServer((req, res) => {
        // Set CORS headers
        res.setHeader('Access-Control-Allow-Origin', '*')
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type')

        if (req.method === 'OPTIONS') {
          res.writeHead(204)
          res.end()
          return
        }

        const parsedUrl = new URL(req.url ?? '/', 'http://localhost:' + this.port)
        const pathname = parsedUrl.pathname

        if (pathname === '/api/state' && req.method === 'GET') {
          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify(this.latestState))
          return
        }

        // Official vMix 29 HTTP API: GET /api or GET /api/
        if ((pathname === '/api' || pathname === '/api/') && req.method === 'GET') {
          const fn = parsedUrl.searchParams.get('Function')
          if (fn) {
            this.handleVmixFunction(fn, parsedUrl.searchParams)
          }
          res.writeHead(200, { 'Content-Type': 'text/xml; charset=utf-8' })
          res.end(this.renderVmixXml())
          return
        }

        if (pathname === '/api/action' && req.method === 'POST') {
          let body = ''
          req.on('data', (chunk) => {
            body += chunk
          })
          req.on('end', () => {
            try {
              const data = JSON.parse(body || '{}')
              if (data && typeof data.action === 'string') {
                this.onAction(data.action, data)
                res.writeHead(200, { 'Content-Type': 'application/json' })
                res.end(JSON.stringify({ ok: true }))
              } else {
                res.writeHead(400, { 'Content-Type': 'application/json' })
                res.end(JSON.stringify({ error: 'Missing action field' }))
              }
            } catch (err) {
              res.writeHead(400, { 'Content-Type': 'application/json' })
              res.end(JSON.stringify({ error: String(err) }))
            }
          })
          return
        }

        // Serve HTML Web Controller
        if (pathname === '/' || pathname === '/index.html') {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
          res.end(this.renderHtml())
          return
        }

        res.writeHead(404, { 'Content-Type': 'text/plain' })
        res.end('Not found')
      })

      server.on('error', (err) => {
        console.error('[WebController] Server error:', err)
        reject(err)
      })

      server.listen(this.port, '0.0.0.0', () => {
        console.log(`[WebController] OpenMix Web Controller running at http://localhost:${this.port}`)
        this.server = server
        resolve()
      })
    })
  }

  public resolveInputId(identifier: string | null): string | null {
    if (!identifier) return null
    const trimmed = identifier.trim()
    // Match direct ID
    const direct = this.latestState.inputs.find((i) => i.id === trimmed)
    if (direct) return direct.id

    // Match 1-based number
    const num = parseInt(trimmed, 10)
    if (!isNaN(num) && num >= 1 && num <= this.latestState.inputs.length) {
      return this.latestState.inputs[num - 1]?.id ?? null
    }

    // Match name (case-insensitive)
    const byName = this.latestState.inputs.find(
      (i) => i.name.toLowerCase() === trimmed.toLowerCase()
    )
    if (byName) return byName.id

    return null
  }

  private handleVmixFunction(fn: string, params: URLSearchParams): void {
    const inputParam = params.get('Input')
    const valueParam = params.get('Value')
    const resolvedInputId = this.resolveInputId(inputParam)

    switch (fn.toLowerCase()) {
      case 'cut':
        this.onAction('cut')
        break
      case 'fade':
      case 'merge':
      case 'wipe':
      case 'cube':
      case 'fly':
        this.onAction('auto', { duration: parseInt(params.get('Duration') || '500', 10) })
        break
      case 'quickplay':
        this.onAction('quickPlay')
        break
      case 'fadetoblack':
      case 'ftb':
        this.onAction('ftb')
        break
      case 'activeinput':
        if (resolvedInputId) {
          this.onAction('program', { inputId: resolvedInputId })
        }
        break
      case 'previewinput':
        if (resolvedInputId) {
          this.onAction('preview', { inputId: resolvedInputId })
        }
        break
      case 'overlayinput1':
      case 'overlayinput2':
      case 'overlayinput3':
      case 'overlayinput4': {
        const ch = parseInt(fn.replace(/^overlayinput/i, ''), 10)
        this.onAction('overlay', { channel: ch, inputId: resolvedInputId || this.latestState.inputs[0]?.id })
        break
      }
      case 'overlayinput1in':
      case 'overlayinput2in':
      case 'overlayinput3in':
      case 'overlayinput4in': {
        const ch = parseInt(fn.replace(/^overlayinput/i, '').replace(/in$/i, ''), 10)
        this.onAction('overlayIn', { channel: ch, inputId: resolvedInputId || this.latestState.inputs[0]?.id })
        break
      }
      case 'overlayinput1out':
      case 'overlayinput2out':
      case 'overlayinput3out':
      case 'overlayinput4out': {
        const ch = parseInt(fn.replace(/^overlayinput/i, '').replace(/out$/i, ''), 10)
        this.onAction('overlayOut', { channel: ch })
        break
      }
      case 'overlayinputalloff':
        this.onAction('overlayAllOff')
        break
      case 'audio':
      case 'audioon':
      case 'audiooff':
        if (resolvedInputId) {
          this.onAction('audioMute', { inputId: resolvedInputId })
        }
        break
      case 'solo':
      case 'soloon':
      case 'solooff':
        if (resolvedInputId) {
          this.onAction('solo', { inputId: resolvedInputId })
        }
        break
      case 'setvolume':
        if (resolvedInputId && valueParam) {
          this.onAction('setVolume', { inputId: resolvedInputId, volume: parseFloat(valueParam) })
        }
        break
      case 'setmastervolume':
        if (valueParam) {
          this.onAction('setMasterVolume', { volume: parseFloat(valueParam) })
        }
        break
      case 'startrecording':
      case 'stoprecording':
      case 'startstoprecording':
        this.onAction('toggleRecording')
        break
      case 'startstreaming':
      case 'stopstreaming':
      case 'startstopstreaming':
        this.onAction('toggleStreaming')
        break
      case 'fullscreen':
      case 'fullscreenon':
      case 'fullscreenoff':
        this.onAction('toggleFullscreen')
        break
      case 'settext':
        if (resolvedInputId) {
          this.onAction('setText', {
            inputId: resolvedInputId,
            selectedName: params.get('SelectedName') || '',
            value: valueParam || ''
          })
        }
        break
      default:
        // Generic action dispatch
        this.onAction(fn, Object.fromEntries(params.entries()))
        break
    }
  }

  private renderVmixXml(): string {
    const esc = (s?: string | null): string =>
      (s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;')

    const progIdx = this.latestState.inputs.findIndex((i) => i.isProgram)
    const prevIdx = this.latestState.inputs.findIndex((i) => i.isPreview)
    const progNum = progIdx >= 0 ? progIdx + 1 : 1
    const prevNum = prevIdx >= 0 ? prevIdx + 1 : 2

    const inputsXml = this.latestState.inputs
      .map((inp, idx) => {
        const num = idx + 1
        const muted = inp.audioMuted ? 'True' : 'False'
        const stateStr = inp.isProgram ? 'Running' : 'Paused'
        return `    <input key="${inp.id}" number="${num}" type="${esc(inp.kind)}" title="${esc(inp.name)}" shortTitle="${esc(inp.name)}" state="${stateStr}" position="0" duration="0" loop="False" muted="${muted}" volume="100" balance="0" solo="False" audiobusses="M">${esc(inp.name)}</input>`
      })
      .join('\n')

    const overlaysXml = (this.latestState.overlays || [])
      .map((o) => `    <overlay number="${o.channel}" key="${o.inputId || ''}" />`)
      .join('\n')

    return `<?xml version="1.0" encoding="utf-8"?>
<vmix>
  <version>29.0.0.50</version>
  <edition>4K</edition>
  <preset>OpenMix</preset>
  <inputs>
${inputsXml}
  </inputs>
  <overlays>
${overlaysXml}
  </overlays>
  <preview>${prevNum}</preview>
  <active>${progNum}</active>
  <fadeToBlack>${this.latestState.ftb ? 'True' : 'False'}</fadeToBlack>
  <transitions>
    <transition number="1" name="Fade" duration="500" />
    <transition number="2" name="Merge" duration="1000" />
    <transition number="3" name="Wipe" duration="1000" />
    <transition number="4" name="Cube" duration="1000" />
  </transitions>
  <recording>${this.latestState.recording ? 'True' : 'False'}</recording>
  <external>False</external>
  <streaming>${this.latestState.streaming ? 'True' : 'False'}</streaming>
  <playList>False</playList>
  <multiCorder>False</multiCorder>
  <fullscreen>False</fullscreen>
  <audio>
    <master volume="100" muted="False" meterF1="0.0" meterF2="0.0" headphonesVolume="100" />
    <busa volume="100" muted="False" meterF1="0.0" meterF2="0.0" />
    <busb volume="100" muted="False" meterF1="0.0" meterF2="0.0" />
  </audio>
</vmix>`
  }

  private renderHtml(): string {
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
  <title>OpenMix Web Controller</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; -webkit-tap-highlight-color: transparent; }
    body {
      background: #0b0f17;
      color: #f1f5f9;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      user-select: none;
      -webkit-user-select: none;
      padding-bottom: 30px;
    }
    header {
      background: #131b26;
      border-bottom: 2px solid #243042;
      padding: 10px 16px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      position: sticky;
      top: 0;
      z-index: 100;
    }
    .logo { font-size: 16px; font-weight: 800; letter-spacing: 0.5px; color: #38bdf8; }
    .status-strip { display: flex; gap: 8px; align-items: center; }
    .badge {
      font-size: 10px; font-weight: 700; padding: 3px 8px; border-radius: 3px; text-transform: uppercase;
    }
    .badge-rec { background: #dc2626; color: #fff; display: none; }
    .badge-stream { background: #16a34a; color: #fff; display: none; }
    .badge-live { background: #e11d48; color: #fff; animation: pulse 1.5s infinite; }
    @keyframes pulse { 0% { opacity: 1; } 50% { opacity: 0.5; } 100% { opacity: 1; } }

    /* Switcher Controls */
    .controls-bar {
      display: grid;
      grid-template-columns: 1fr 1fr 1fr;
      gap: 10px;
      padding: 14px 16px;
      background: #16202e;
      border-bottom: 1px solid #28374d;
    }
    .btn-switch {
      padding: 16px 8px;
      font-size: 15px;
      font-weight: 800;
      border-radius: 6px;
      border: 1px solid transparent;
      cursor: pointer;
      text-transform: uppercase;
      box-shadow: 0 2px 4px rgba(0,0,0,0.4);
      transition: transform 0.08s ease, filter 0.08s ease;
    }
    .btn-switch:active { transform: scale(0.96); filter: brightness(1.2); }
    .btn-cut { background: linear-gradient(180deg, #dc2626 0%, #b91c1c 100%); color: #fff; border-color: #ef4444; }
    .btn-auto { background: linear-gradient(180deg, #16a34a 0%, #15803d 100%); color: #fff; border-color: #22c55e; }
    .btn-ftb { background: linear-gradient(180deg, #334155 0%, #1e293b 100%); color: #f87171; border-color: #475569; }
    .btn-ftb.is-active { background: #dc2626; color: #fff; border-color: #f87171; }

    /* Overlays Row */
    .overlay-bar {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      padding: 10px 16px;
      background: #0f1724;
      border-bottom: 1px solid #1e2a3a;
      align-items: center;
    }
    .overlay-label { font-size: 11px; font-weight: 700; color: #64748b; text-transform: uppercase; }
    .btn-ovl {
      flex: 1 1 64px;
      padding: 8px 4px;
      font-size: 12px;
      font-weight: 700;
      background: #1c2534;
      border: 1px solid #334155;
      color: #94a3b8;
      border-radius: 4px;
      cursor: pointer;
    }
    .btn-ovl.is-active { background: #2563eb; color: #fff; border-color: #3b82f6; }

    /* Inputs Grid */
    .section-title {
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: #64748b;
      padding: 12px 16px 6px;
    }
    .inputs-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
      gap: 12px;
      padding: 8px 16px;
    }
    .input-card {
      background: #182230;
      border: 2px solid #2d3b4e;
      border-radius: 6px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      box-shadow: 0 2px 6px rgba(0,0,0,0.3);
      transition: border-color 0.15s ease, box-shadow 0.15s ease;
    }
    .input-card.is-program {
      border-color: #ef4444;
      box-shadow: 0 0 12px rgba(239,68,68,0.5);
    }
    .input-card.is-preview {
      border-color: #22c55e;
      box-shadow: 0 0 12px rgba(34,197,94,0.5);
    }
    .card-header {
      padding: 6px 8px;
      background: #121924;
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 1px solid #28374d;
    }
    .card-num { font-size: 11px; font-weight: 800; color: #38bdf8; }
    .card-name { font-size: 12px; font-weight: 600; color: #f1f5f9; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 110px; }
    .card-body {
      padding: 12px 8px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      flex: 1;
    }
    .btn-card-pvw {
      padding: 10px 4px;
      font-size: 13px;
      font-weight: 700;
      background: #1e293b;
      border: 1px solid #3b82f6;
      color: #60a5fa;
      border-radius: 4px;
      cursor: pointer;
      text-transform: uppercase;
    }
    .btn-card-cut {
      padding: 10px 4px;
      font-size: 13px;
      font-weight: 700;
      background: #2d1519;
      border: 1px solid #ef4444;
      color: #f87171;
      border-radius: 4px;
      cursor: pointer;
      text-transform: uppercase;
    }
    .btn-card-audio {
      padding: 6px 4px;
      font-size: 11px;
      font-weight: 600;
      background: #1e293b;
      border: 1px solid #475569;
      color: #94a3b8;
      border-radius: 4px;
      cursor: pointer;
    }
    .btn-card-audio.is-active { background: #065f46; color: #34d399; border-color: #10b981; }
  </style>
</head>
<body>
  <header>
    <div class="logo">OPENMIX CONTROLLER</div>
    <div class="status-strip">
      <div id="badge-rec" class="badge badge-rec">REC</div>
      <div id="badge-stream" class="badge badge-stream">STREAM</div>
      <div class="badge badge-live">LIVE</div>
    </div>
  </header>

  <div class="controls-bar">
    <button class="btn-switch btn-cut" onclick="sendAction('cut')">CUT</button>
    <button class="btn-switch btn-auto" onclick="sendAction('auto')">AUTO</button>
    <button id="btn-ftb" class="btn-switch btn-ftb" onclick="sendAction('ftb')">FTB</button>
  </div>

  <div class="overlay-bar">
    <span class="overlay-label">DSK:</span>
    <button id="ovl-1" class="btn-ovl" onclick="sendAction('overlay', { channel: 1 })">OVL 1</button>
    <button id="ovl-2" class="btn-ovl" onclick="sendAction('overlay', { channel: 2 })">OVL 2</button>
    <button id="ovl-3" class="btn-ovl" onclick="sendAction('overlay', { channel: 3 })">OVL 3</button>
    <button id="ovl-4" class="btn-ovl" onclick="sendAction('overlay', { channel: 4 })">OVL 4</button>
    <button id="ovl-5" class="btn-ovl" onclick="sendAction('overlay', { channel: 5 })">OVL 5</button>
    <button id="ovl-6" class="btn-ovl" onclick="sendAction('overlay', { channel: 6 })">OVL 6</button>
    <button id="ovl-7" class="btn-ovl" onclick="sendAction('overlay', { channel: 7 })">OVL 7</button>
    <button id="ovl-8" class="btn-ovl" onclick="sendAction('overlay', { channel: 8 })">OVL 8</button>
    <button id="ovl-9" class="btn-ovl" onclick="sendAction('overlay', { channel: 9 })">OVL 9</button>
    <button id="ovl-10" class="btn-ovl" onclick="sendAction('overlay', { channel: 10 })">OVL 10</button>
  </div>

  <div class="section-title">INPUT BANK</div>
  <div id="inputs-container" class="inputs-grid">
    <div style="color: #64748b; font-size: 12px; padding: 10px;">Connecting to OpenMix...</div>
  </div>

  <script>
    async function sendAction(action, payload = {}) {
      try {
        await fetch('/api/action', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action, ...payload })
        });
        updateState();
      } catch (err) {
        console.error('Action error:', err);
      }
    }

    async function updateState() {
      try {
        const res = await fetch('/api/state');
        if (!res.ok) return;
        const state = await res.json();

        // Update FTB
        const ftbBtn = document.getElementById('btn-ftb');
        if (ftbBtn) {
          if (state.ftb) ftbBtn.classList.add('is-active');
          else ftbBtn.classList.remove('is-active');
        }

        // Update badges
        const recBadge = document.getElementById('badge-rec');
        const streamBadge = document.getElementById('badge-stream');
        if (recBadge) recBadge.style.display = state.recording ? 'inline-block' : 'none';
        if (streamBadge) streamBadge.style.display = state.streaming ? 'inline-block' : 'none';

        // Update overlays
        for (let ch = 1; ch <= 10; ch++) {
          const btn = document.getElementById('ovl-' + ch);
          if (btn) {
            const hasOverlay = (state.overlays || []).some(o => o.channel === ch && o.inputId);
            if (hasOverlay) btn.classList.add('is-active');
            else btn.classList.remove('is-active');
          }
        }

        // Render inputs
        const container = document.getElementById('inputs-container');
        if (container && Array.isArray(state.inputs)) {
          container.innerHTML = state.inputs.map((input, idx) => {
            const isProg = input.isProgram;
            const isPrev = input.isPreview;
            const cardClass = isProg ? 'is-program' : isPrev ? 'is-preview' : '';
            return \`
              <div class="input-card \${cardClass}">
                <div class="card-header">
                  <span class="card-num">#\${idx + 1}</span>
                  <span class="card-name" title="\${input.name}">\${input.name}</span>
                </div>
                <div class="card-body">
                  <button class="btn-card-pvw" onclick="sendAction('preview', { inputId: '\${input.id}' })">PREVIEW</button>
                  <button class="btn-card-cut" onclick="sendAction('program', { inputId: '\${input.id}' })">CUT</button>
                  <button class="btn-card-audio \${input.audioMuted ? '' : 'is-active'}" onclick="sendAction('audioMute', { inputId: '\${input.id}' })">
                    \${input.audioMuted ? 'MUTED' : 'AUDIO ON'}
                  </button>
                </div>
              </div>
            \`;
          }).join('');
        }
      } catch (err) {
        // Retry
      }
    }

    setInterval(updateState, 400);
    updateState();
  </script>
</body>
</html>`
  }
}
