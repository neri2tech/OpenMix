import React from 'react'

export interface MultiViewPresetItem {
  id: string
  label: string
}

export const MV_PRESETS: readonly MultiViewPresetItem[] = [
  { id: 'full', label: '1 - Full Screen' },
  { id: '2-box-split', label: '2 - Split L/R' },
  { id: '2-box', label: '2 - Spaced Split' },
  { id: '2-box-vertical', label: '2 - Top / Bottom' },
  { id: '2-box-3d-angle', label: '2 - 3D Angled' },
  { id: '2-box-3d-stage', label: '2 - 3D Stage' },
  { id: '3-box-left', label: '3 - 1 Left + 2 Right' },
  { id: '3-box-right', label: '3 - 2 Left + 1 Right' },
  { id: '3-box-bottom', label: '3 - 1 Top + 2 Bottom' },
  { id: '4-box', label: '4 - Quad 2x2' },
  { id: '4-box-bottom', label: '4 - 1 Top + 3 Bottom' },
  { id: 'pip-bottom-right', label: 'PiP - Bottom Right' },
  { id: 'pip-bottom-left', label: 'PiP - Bottom Left' },
  { id: 'pip-top-right', label: 'PiP - Top Right' },
  { id: 'pip-top-left', label: 'PiP - Top Left' },
  { id: 'pip-sidebar', label: '1+3 - Sidebar' },
  { id: 'pip-bottom-row', label: '1+4 - Bottom Row' },
  { id: '6-box', label: '6 - Grid 2x3' },
  { id: '8-box', label: '8 - Grid 1+7' },
  { id: '9-box', label: '9 - Grid 3x3' },
  { id: '10-box', label: '10 - Grid 2x5' },
  { id: 'custom-grid', label: 'Custom - Grid' }
] as const

export function renderTemplateThumbnail(tplId: string): React.JSX.Element {
  switch (tplId) {
    case 'full':
    case '1-box':
      return (
        <svg viewBox="0 0 160 90" style={{ width: '100%', height: '100%', display: 'block' }}>
          <rect x="0" y="0" width="160" height="90" fill="#0033ff" />
          <text x="14" y="26" fill="#ffffff" fontSize="18" fontWeight="bold" fontFamily="Arial, sans-serif">1</text>
        </svg>
      )
    case '2-box-split':
      return (
        <svg viewBox="0 0 160 90" style={{ width: '100%', height: '100%', display: 'block' }}>
          <rect x="0" y="0" width="80" height="90" fill="#0033ff" />
          <text x="20" y="30" fill="#ffffff" fontSize="16" fontWeight="bold" fontFamily="Arial, sans-serif">1</text>
          <rect x="80" y="0" width="80" height="90" fill="#ff0000" />
          <text x="132" y="30" fill="#ffffff" fontSize="16" fontWeight="bold" fontFamily="Arial, sans-serif">2</text>
        </svg>
      )
    case '2-box':
      return (
        <svg viewBox="0 0 160 90" style={{ width: '100%', height: '100%', display: 'block' }}>
          <rect x="10" y="14" width="66" height="62" fill="#0033ff" />
          <text x="26" y="44" fill="#ffffff" fontSize="16" fontWeight="bold" fontFamily="Arial, sans-serif">1</text>
          <rect x="84" y="14" width="66" height="62" fill="#ff0000" />
          <text x="100" y="44" fill="#ffffff" fontSize="16" fontWeight="bold" fontFamily="Arial, sans-serif">2</text>
        </svg>
      )
    case '2-box-vertical':
      return (
        <svg viewBox="0 0 160 90" style={{ width: '100%', height: '100%', display: 'block' }}>
          <rect x="24" y="4" width="112" height="40" fill="#0033ff" />
          <text x="76" y="28" fill="#ffffff" fontSize="15" fontWeight="bold" fontFamily="Arial, sans-serif">1</text>
          <rect x="24" y="46" width="112" height="40" fill="#ff0000" />
          <text x="76" y="70" fill="#ffffff" fontSize="15" fontWeight="bold" fontFamily="Arial, sans-serif">2</text>
        </svg>
      )
    case '2-box-3d-angle':
      return (
        <svg viewBox="0 0 160 90" style={{ width: '100%', height: '100%', display: 'block' }}>
          <polygon points="6,6 70,22 70,68 6,84" fill="#0033ff" />
          <text x="26" y="50" fill="#ffffff" fontSize="16" fontWeight="bold" fontFamily="Arial, sans-serif">1</text>
          <polygon points="90,22 154,6 154,84 90,68" fill="#ff0000" />
          <text x="124" y="50" fill="#ffffff" fontSize="16" fontWeight="bold" fontFamily="Arial, sans-serif">2</text>
        </svg>
      )
    case '2-box-3d-stage':
      return (
        <svg viewBox="0 0 160 90" style={{ width: '100%', height: '100%', display: 'block' }}>
          <polygon points="8,4 152,4 116,42 44,42" fill="#0033ff" />
          <text x="76" y="26" fill="#ffffff" fontSize="15" fontWeight="bold" fontFamily="Arial, sans-serif">1</text>
          <polygon points="44,48 116,48 152,86 8,86" fill="#ff0000" />
          <text x="76" y="72" fill="#ffffff" fontSize="15" fontWeight="bold" fontFamily="Arial, sans-serif">2</text>
        </svg>
      )
    case '3-box':
    case '3-box-left':
      return (
        <svg viewBox="0 0 160 90" style={{ width: '100%', height: '100%', display: 'block' }}>
          <rect x="6" y="8" width="92" height="74" fill="#0033ff" />
          <text x="46" y="48" fill="#ffffff" fontSize="16" fontWeight="bold" fontFamily="Arial, sans-serif">1</text>
          <rect x="104" y="8" width="50" height="34" fill="#ff0000" />
          <text x="124" y="30" fill="#ffffff" fontSize="13" fontWeight="bold" fontFamily="Arial, sans-serif">2</text>
          <rect x="104" y="48" width="50" height="34" fill="#00aa00" />
          <text x="124" y="70" fill="#ffffff" fontSize="13" fontWeight="bold" fontFamily="Arial, sans-serif">3</text>
        </svg>
      )
    case '3-box-right':
      return (
        <svg viewBox="0 0 160 90" style={{ width: '100%', height: '100%', display: 'block' }}>
          <rect x="6" y="8" width="50" height="34" fill="#0033ff" />
          <text x="26" y="30" fill="#ffffff" fontSize="13" fontWeight="bold" fontFamily="Arial, sans-serif">1</text>
          <rect x="6" y="48" width="50" height="34" fill="#ff0000" />
          <text x="26" y="70" fill="#ffffff" fontSize="13" fontWeight="bold" fontFamily="Arial, sans-serif">2</text>
          <rect x="62" y="8" width="92" height="74" fill="#00aa00" />
          <text x="102" y="48" fill="#ffffff" fontSize="16" fontWeight="bold" fontFamily="Arial, sans-serif">3</text>
        </svg>
      )
    case '3-box-bottom':
      return (
        <svg viewBox="0 0 160 90" style={{ width: '100%', height: '100%', display: 'block' }}>
          <rect x="6" y="6" width="148" height="44" fill="#0033ff" />
          <text x="76" y="32" fill="#ffffff" fontSize="15" fontWeight="bold" fontFamily="Arial, sans-serif">1</text>
          <rect x="6" y="54" width="71" height="30" fill="#ff0000" />
          <text x="36" y="74" fill="#ffffff" fontSize="13" fontWeight="bold" fontFamily="Arial, sans-serif">2</text>
          <rect x="83" y="54" width="71" height="30" fill="#00aa00" />
          <text x="113" y="74" fill="#ffffff" fontSize="13" fontWeight="bold" fontFamily="Arial, sans-serif">3</text>
        </svg>
      )
    case '4-box':
      return (
        <svg viewBox="0 0 160 90" style={{ width: '100%', height: '100%', display: 'block' }}>
          <rect x="6" y="6" width="71" height="36" fill="#0033ff" />
          <text x="36" y="28" fill="#ffffff" fontSize="13" fontWeight="bold" fontFamily="Arial, sans-serif">1</text>
          <rect x="83" y="6" width="71" height="36" fill="#ff0000" />
          <text x="113" y="28" fill="#ffffff" fontSize="13" fontWeight="bold" fontFamily="Arial, sans-serif">2</text>
          <rect x="6" y="48" width="71" height="36" fill="#00aa00" />
          <text x="36" y="70" fill="#ffffff" fontSize="13" fontWeight="bold" fontFamily="Arial, sans-serif">3</text>
          <rect x="83" y="48" width="71" height="36" fill="#ff9900" />
          <text x="113" y="70" fill="#ffffff" fontSize="13" fontWeight="bold" fontFamily="Arial, sans-serif">4</text>
        </svg>
      )
    case '4-box-bottom':
      return (
        <svg viewBox="0 0 160 90" style={{ width: '100%', height: '100%', display: 'block' }}>
          <rect x="6" y="4" width="148" height="50" fill="#0033ff" />
          <text x="76" y="32" fill="#ffffff" fontSize="15" fontWeight="bold" fontFamily="Arial, sans-serif">1</text>
          <rect x="6" y="58" width="46" height="28" fill="#ff0000" />
          <text x="24" y="76" fill="#ffffff" fontSize="12" fontWeight="bold" fontFamily="Arial, sans-serif">2</text>
          <rect x="57" y="58" width="46" height="28" fill="#00aa00" />
          <text x="75" y="76" fill="#ffffff" fontSize="12" fontWeight="bold" fontFamily="Arial, sans-serif">3</text>
          <rect x="108" y="58" width="46" height="28" fill="#ff9900" />
          <text x="126" y="76" fill="#ffffff" fontSize="12" fontWeight="bold" fontFamily="Arial, sans-serif">4</text>
        </svg>
      )
    case 'pip-bottom-right':
      return (
        <svg viewBox="0 0 160 90" style={{ width: '100%', height: '100%', display: 'block' }}>
          <rect x="0" y="0" width="160" height="90" fill="#0033ff" />
          <text x="14" y="24" fill="#ffffff" fontSize="16" fontWeight="bold" fontFamily="Arial, sans-serif">1</text>
          <rect x="106" y="54" width="48" height="30" fill="#ff0000" stroke="#ffffff" strokeWidth="1.5" />
          <text x="126" y="74" fill="#ffffff" fontSize="13" fontWeight="bold" fontFamily="Arial, sans-serif">2</text>
        </svg>
      )
    case 'pip-bottom-left':
      return (
        <svg viewBox="0 0 160 90" style={{ width: '100%', height: '100%', display: 'block' }}>
          <rect x="0" y="0" width="160" height="90" fill="#0033ff" />
          <text x="136" y="24" fill="#ffffff" fontSize="16" fontWeight="bold" fontFamily="Arial, sans-serif">1</text>
          <rect x="6" y="54" width="48" height="30" fill="#ff0000" stroke="#ffffff" strokeWidth="1.5" />
          <text x="26" y="74" fill="#ffffff" fontSize="13" fontWeight="bold" fontFamily="Arial, sans-serif">2</text>
        </svg>
      )
    case 'pip-top-right':
      return (
        <svg viewBox="0 0 160 90" style={{ width: '100%', height: '100%', display: 'block' }}>
          <rect x="0" y="0" width="160" height="90" fill="#0033ff" />
          <text x="14" y="74" fill="#ffffff" fontSize="16" fontWeight="bold" fontFamily="Arial, sans-serif">1</text>
          <rect x="106" y="6" width="48" height="30" fill="#ff0000" stroke="#ffffff" strokeWidth="1.5" />
          <text x="126" y="26" fill="#ffffff" fontSize="13" fontWeight="bold" fontFamily="Arial, sans-serif">2</text>
        </svg>
      )
    case 'pip-top-left':
      return (
        <svg viewBox="0 0 160 90" style={{ width: '100%', height: '100%', display: 'block' }}>
          <rect x="0" y="0" width="160" height="90" fill="#0033ff" />
          <text x="136" y="74" fill="#ffffff" fontSize="16" fontWeight="bold" fontFamily="Arial, sans-serif">1</text>
          <rect x="6" y="6" width="48" height="30" fill="#ff0000" stroke="#ffffff" strokeWidth="1.5" />
          <text x="26" y="26" fill="#ffffff" fontSize="13" fontWeight="bold" fontFamily="Arial, sans-serif">2</text>
        </svg>
      )
    case 'pip-sidebar':
      return (
        <svg viewBox="0 0 160 90" style={{ width: '100%', height: '100%', display: 'block' }}>
          <rect x="6" y="6" width="106" height="78" fill="#0033ff" />
          <text x="54" y="48" fill="#ffffff" fontSize="16" fontWeight="bold" fontFamily="Arial, sans-serif">1</text>
          <rect x="118" y="6" width="36" height="23" fill="#ff0000" />
          <text x="132" y="22" fill="#ffffff" fontSize="11" fontWeight="bold" fontFamily="Arial, sans-serif">2</text>
          <rect x="118" y="33" width="36" height="23" fill="#00aa00" />
          <text x="132" y="49" fill="#ffffff" fontSize="11" fontWeight="bold" fontFamily="Arial, sans-serif">3</text>
          <rect x="118" y="61" width="36" height="23" fill="#ff9900" />
          <text x="132" y="77" fill="#ffffff" fontSize="11" fontWeight="bold" fontFamily="Arial, sans-serif">4</text>
        </svg>
      )
    case 'pip-bottom-row':
      return (
        <svg viewBox="0 0 160 90" style={{ width: '100%', height: '100%', display: 'block' }}>
          <rect x="4" y="4" width="152" height="52" fill="#0033ff" />
          <text x="76" y="32" fill="#ffffff" fontSize="15" fontWeight="bold" fontFamily="Arial, sans-serif">1</text>
          <rect x="4" y="60" width="35" height="26" fill="#ff0000" />
          <text x="18" y="76" fill="#ffffff" fontSize="11" fontWeight="bold" fontFamily="Arial, sans-serif">2</text>
          <rect x="43" y="60" width="35" height="26" fill="#00aa00" />
          <text x="57" y="76" fill="#ffffff" fontSize="11" fontWeight="bold" fontFamily="Arial, sans-serif">3</text>
          <rect x="82" y="60" width="35" height="26" fill="#ff9900" />
          <text x="96" y="76" fill="#ffffff" fontSize="11" fontWeight="bold" fontFamily="Arial, sans-serif">4</text>
          <rect x="121" y="60" width="35" height="26" fill="#9900cc" />
          <text x="135" y="76" fill="#ffffff" fontSize="11" fontWeight="bold" fontFamily="Arial, sans-serif">5</text>
        </svg>
      )
    case '6-box':
      return (
        <svg viewBox="0 0 160 90" style={{ width: '100%', height: '100%', display: 'block' }}>
          {[0, 1, 2].map((c) =>
            [0, 1].map((r) => {
              const num = r * 3 + c + 1
              const colors = ['#0033ff', '#ff0000', '#00aa00', '#ff9900', '#9900cc', '#00cccc']
              return (
                <g key={num}>
                  <rect x={6 + c * 50} y={6 + r * 40} width="46" height="34" fill={colors[num - 1]} />
                  <text x={26 + c * 50} y={28 + r * 40} fill="#ffffff" fontSize="12" fontWeight="bold" fontFamily="Arial, sans-serif">{num}</text>
                </g>
              )
            })
          )}
        </svg>
      )
    case '8-box':
      return (
        <svg viewBox="0 0 160 90" style={{ width: '100%', height: '100%', display: 'block' }}>
          <rect x="6" y="6" width="100" height="54" fill="#0033ff" />
          <text x="50" y="36" fill="#ffffff" fontSize="15" fontWeight="bold" fontFamily="Arial, sans-serif">1</text>
          <rect x="112" y="6" width="42" height="24" fill="#ff0000" />
          <text x="130" y="22" fill="#ffffff" fontSize="11" fontWeight="bold" fontFamily="Arial, sans-serif">2</text>
          <rect x="112" y="36" width="42" height="24" fill="#00aa00" />
          <text x="130" y="52" fill="#ffffff" fontSize="11" fontWeight="bold" fontFamily="Arial, sans-serif">3</text>
          {[0, 1, 2, 3, 4].map((c) => (
            <g key={c}>
              <rect x={6 + c * 30} y={66} width="26" height="18" fill="#ff9900" />
              <text x={16 + c * 30} y={79} fill="#ffffff" fontSize="9" fontWeight="bold" fontFamily="Arial, sans-serif">{c + 4}</text>
            </g>
          ))}
        </svg>
      )
    case '9-box':
      return (
        <svg viewBox="0 0 160 90" style={{ width: '100%', height: '100%', display: 'block' }}>
          {[0, 1, 2].map((c) =>
            [0, 1, 2].map((r) => {
              const num = r * 3 + c + 1
              const colors = ['#0033ff', '#ff0000', '#00aa00', '#ff9900', '#9900cc', '#00cccc', '#e11d48', '#2563eb', '#16a34a']
              return (
                <g key={num}>
                  <rect x={6 + c * 50} y={4 + r * 28} width="46" height="24" fill={colors[num - 1]} />
                  <text x={26 + c * 50} y={20 + r * 28} fill="#ffffff" fontSize="11" fontWeight="bold" fontFamily="Arial, sans-serif">{num}</text>
                </g>
              )
            })
          )}
        </svg>
      )
    case 'custom-grid':
      return (
        <svg viewBox="0 0 160 90" style={{ width: '100%', height: '100%', display: 'block' }}>
          <rect x="4" y="4" width="152" height="82" fill="#0f172a" stroke="#38bdf8" strokeWidth="2" strokeDasharray="4 2" />
          <text x="44" y="48" fill="#38bdf8" fontSize="13" fontWeight="bold" fontFamily="Arial, sans-serif">Custom Grid</text>
        </svg>
      )
    case '10-box':
    default:
      return (
        <svg viewBox="0 0 160 90" style={{ width: '100%', height: '100%', display: 'block' }}>
          {[0, 1, 2, 3, 4].map((c) =>
            [0, 1].map((r) => {
              const num = r * 5 + c + 1
              const colors = ['#0033ff', '#ff0000', '#00aa00', '#ff9900', '#9900cc', '#00cccc', '#e11d48', '#2563eb', '#16a34a', '#d97706']
              return (
                <g key={num}>
                  <rect x={4 + c * 31} y={6 + r * 40} width="28" height="34" fill={colors[num - 1]} />
                  <text x={14 + c * 31} y={28 + r * 40} fill="#ffffff" fontSize="11" fontWeight="bold" fontFamily="Arial, sans-serif">{num}</text>
                </g>
              )
            })
          )}
        </svg>
      )
  }
}
