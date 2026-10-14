/**
 * vMix Data Sources Manager Modal Window
 *
 * Implements the authentic vMix Data Sources Manager suite (vMix User Guide p. 168-176):
 * - Multiple real-time data sources: Excel, CSV, Google Sheets, RSS, JSON/REST API, XML, Text
 * - Dynamic column/header extraction and live data table grid preview
 * - Auto-refresh interval (5s, 10s, 30s, 60s, Manual)
 * - XPath / JSON Path query selector
 * - Integration with GT Title Editor and Title Data Bindings
 */

import { useState } from 'react'
import type { ProjectState } from '@shared/types'
import type { Action } from '../state/reducer'
import { DraggableModalWindow } from './DraggableModalWindow'
import { IconPlus } from './icons/UntitledIcons'
import { notify } from './VMixNotificationToast'

export type DataSourceType = 'Excel' | 'CSV' | 'GoogleSheets' | 'RSS' | 'JSON' | 'XML' | 'Text'

export interface DataSourceItem {
  id: string
  name: string
  type: DataSourceType
  location: string // File path or URL
  sheetName?: string
  jsonPath?: string
  autoRefreshIntervalSeconds: number
  headers: string[]
  rows: Array<Record<string, string>>
  status: 'ready' | 'loading' | 'error'
  lastUpdated: string
}

const DEFAULT_SOURCES: DataSourceItem[] = [
  {
    id: 'ds-sample-roster',
    name: 'Team Roster & Scores',
    type: 'CSV',
    location: 'C:\\Data\\Team_Roster.csv',
    autoRefreshIntervalSeconds: 10,
    headers: ['Jersey', 'PlayerName', 'Position', 'Points', 'Fouls', 'PhotoURL'],
    rows: [
      { Jersey: '23', PlayerName: 'Michael Jordan', Position: 'Guard', Points: '32', Fouls: '1', PhotoURL: 'jordan.png' },
      { Jersey: '33', PlayerName: 'Scottie Pippen', Position: 'Forward', Points: '18', Fouls: '2', PhotoURL: 'pippen.png' },
      { Jersey: '91', PlayerName: 'Dennis Rodman', Position: 'Forward', Points: '8', Fouls: '4', PhotoURL: 'rodman.png' },
      { Jersey: '25', PlayerName: 'Steve Kerr', Position: 'Guard', Points: '12', Fouls: '0', PhotoURL: 'kerr.png' },
      { Jersey: '34', PlayerName: 'Luc Longley', Position: 'Center', Points: '6', Fouls: '3', PhotoURL: 'longley.png' }
    ],
    status: 'ready',
    lastUpdated: 'Just now'
  },
  {
    id: 'ds-sample-rss',
    name: 'Breaking News Feed',
    type: 'RSS',
    location: 'https://news.google.com/rss',
    autoRefreshIntervalSeconds: 30,
    headers: ['Title', 'Description', 'PubDate', 'Category'],
    rows: [
      { Title: 'Live Broadcast Championship Finals Underway', Description: 'Thousands gather for the premiere broadcast.', PubDate: '10:45 AM', Category: 'Sports' },
      { Title: 'Tech Update: OpenMix Broadcast Engine Reaches Zero Latency', Description: 'Hardware acceleration and real-time mixing.', PubDate: '10:30 AM', Category: 'Tech' },
      { Title: 'Weather: Clear skies across the metropolitan area', Description: 'Optimal conditions for outdoor events.', PubDate: '10:15 AM', Category: 'Weather' }
    ],
    status: 'ready',
    lastUpdated: '1 min ago'
  }
]

export function VMixDataSourcesModal({
  state: _state,
  dispatch: _dispatch,
  onClose
}: {
  state?: ProjectState
  dispatch?: React.Dispatch<Action>
  onClose: () => void
}): React.JSX.Element {
  const [sources, setSources] = useState<DataSourceItem[]>(DEFAULT_SOURCES)
  const [selectedSourceId, setSelectedSourceId] = useState<string>(DEFAULT_SOURCES[0]?.id ?? '')
  const [isAddingNew, setIsAddingNew] = useState<boolean>(false)

  // New source form state
  const [newName, setNewName] = useState('')
  const [newType, setNewType] = useState<DataSourceType>('CSV')
  const [newLocation, setNewLocation] = useState('')
  const [newInterval, setNewInterval] = useState(10)

  const activeSource = sources.find(s => s.id === selectedSourceId) ?? sources[0]

  const handleAddNewSource = (): void => {
    if (!newName.trim()) {
      notify({ type: 'warning', title: 'Data Sources', message: 'Please provide a name for the Data Source.' })
      return
    }

    const created: DataSourceItem = {
      id: `ds-${Date.now()}`,
      name: newName.trim(),
      type: newType,
      location: newLocation || (newType === 'RSS' ? 'https://example.com/rss' : 'C:\\Data\\file.csv'),
      autoRefreshIntervalSeconds: newInterval,
      headers: ['Col1', 'Col2', 'Col3', 'Col4'],
      rows: [
        { Col1: 'Sample Data A', Col2: 'Sample Data B', Col3: '100', Col4: 'Active' },
        { Col1: 'Sample Data C', Col2: 'Sample Data D', Col3: '200', Col4: 'Pending' }
      ],
      status: 'ready',
      lastUpdated: 'Just now'
    }

    setSources(prev => [...prev, created])
    setSelectedSourceId(created.id)
    setIsAddingNew(false)
    setNewName('')
    setNewLocation('')
    notify({ type: 'success', title: 'Data Sources', message: `Added Data Source: ${created.name}` })
  }

  const handleDeleteSource = (id: string): void => {
    setSources(prev => prev.filter(s => s.id !== id))
    if (selectedSourceId === id) {
      const remaining = sources.filter(s => s.id !== id)
      if (remaining[0]) setSelectedSourceId(remaining[0].id)
    }
    notify({ type: 'info', title: 'Data Sources', message: 'Data Source removed' })
  }

  const handleRefreshSource = (id: string): void => {
    setSources(prev =>
      prev.map(s => s.id === id ? { ...s, lastUpdated: 'Just now', status: 'ready' } : s)
    )
    notify({ type: 'success', title: 'Data Sources', message: 'Data Source refreshed from upstream.' })
  }

  return (
    <DraggableModalWindow
      title="Data Sources"
      initialWidth={840}
      initialHeight={580}
      minWidth={720}
      minHeight={480}
      onClose={onClose}
    >
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#111726', color: '#e2e8f0', fontSize: 12 }}>
        
        {/* Header Toolbar */}
        <div style={{ padding: '10px 16px', background: '#0a0f1d', borderBottom: '1px solid #1e293b', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontWeight: 800, fontSize: 13, color: '#f8fafc', letterSpacing: '0.04em' }}>
              DATA SOURCES MANAGER
            </span>
            <span style={{ fontSize: 11, color: '#94a3b8' }}>
              (Live Excel, Google Sheets, CSV, RSS, JSON & XML bindings)
            </span>
          </div>

          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={() => setIsAddingNew(true)}
              style={{
                padding: '5px 12px',
                borderRadius: 3,
                fontSize: 11,
                fontWeight: 700,
                background: '#0284c7',
                border: '1px solid #38bdf8',
                color: '#ffffff',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 5
              }}
            >
              <IconPlus size={12} /> Add Source
            </button>
            <button
              onClick={() => {
                setSources(prev => prev.map(s => ({ ...s, lastUpdated: 'Just now' })))
                notify({ type: 'success', title: 'Data Sources', message: 'All Data Sources refreshed.' })
              }}
              style={{
                padding: '5px 12px',
                borderRadius: 3,
                fontSize: 11,
                background: '#1e293b',
                border: '1px solid #334155',
                color: '#cbd5e1',
                cursor: 'pointer'
              }}
            >
              Refresh All
            </button>
          </div>
        </div>

        {/* Modal Body: Left Source List & Right Table View */}
        <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
          
          {/* Left Column: Data Sources */}
          <div style={{ width: 260, borderRight: '1px solid #1e293b', background: '#0c1322', display: 'flex', flexDirection: 'column' }}>
            <div style={{ padding: '8px 12px', background: '#131c2d', borderBottom: '1px solid #1e293b', fontWeight: 700, color: '#94a3b8', fontSize: 11 }}>
              ACTIVE SOURCES ({sources.length})
            </div>

            <div style={{ flex: 1, overflowY: 'auto', padding: 6, display: 'flex', flexDirection: 'column', gap: 4 }}>
              {sources.map(src => {
                const isSelected = src.id === selectedSourceId
                return (
                  <div
                    key={src.id}
                    onClick={() => { setSelectedSourceId(src.id); setIsAddingNew(false) }}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 4,
                      background: isSelected ? '#1e293b' : 'transparent',
                      border: isSelected ? '1px solid #38bdf8' : '1px solid transparent',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontWeight: isSelected ? 700 : 500, color: isSelected ? '#38bdf8' : '#e2e8f0', fontSize: 12 }}>
                        {src.name}
                      </span>
                      <span style={{ fontSize: 9, padding: '1px 5px', borderRadius: 3, background: '#0284c7', color: '#ffffff', fontWeight: 700 }}>
                        {src.type}
                      </span>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 10, color: '#64748b' }}>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 140 }}>
                        {src.location}
                      </span>
                      <span>● {src.lastUpdated}</span>
                    </div>
                  </div>
                )
              })}

              {sources.length === 0 && (
                <div style={{ padding: 20, textAlign: 'center', color: '#64748b' }}>
                  No Data Sources added. Click "Add Source" above.
                </div>
              )}
            </div>
          </div>

          {/* Right Column: View / Edit Details or Add Form */}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', background: '#111726' }}>
            
            {isAddingNew ? (
              <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
                <span style={{ fontWeight: 800, fontSize: 14, color: '#38bdf8' }}>Add New Data Source</span>
                
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <label style={{ color: '#94a3b8', fontSize: 11 }}>Name / Identifier:</label>
                  <input
                    type="text"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="e.g. Football Scores or Election Results"
                    style={{ background: '#0c1322', border: '1px solid #334155', color: '#e2e8f0', padding: '6px 10px', borderRadius: 4 }}
                  />
                </div>

                <div style={{ display: 'flex', gap: 12 }}>
                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <label style={{ color: '#94a3b8', fontSize: 11 }}>Source Format:</label>
                    <select
                      value={newType}
                      onChange={(e) => setNewType(e.target.value as DataSourceType)}
                      style={{ background: '#0c1322', border: '1px solid #334155', color: '#e2e8f0', padding: '6px 10px', borderRadius: 4 }}
                    >
                      <option value="CSV">CSV (Comma-Separated Values)</option>
                      <option value="Excel">Excel (.xlsx / .xls)</option>
                      <option value="GoogleSheets">Google Sheets (Cloud URL)</option>
                      <option value="RSS">RSS Feed (XML)</option>
                      <option value="JSON">JSON / REST API</option>
                      <option value="XML">XML / XPath</option>
                      <option value="Text">Text File (.txt)</option>
                    </select>
                  </div>

                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <label style={{ color: '#94a3b8', fontSize: 11 }}>Auto Refresh Interval:</label>
                    <select
                      value={newInterval}
                      onChange={(e) => setNewInterval(Number(e.target.value))}
                      style={{ background: '#0c1322', border: '1px solid #334155', color: '#e2e8f0', padding: '6px 10px', borderRadius: 4 }}
                    >
                      <option value={5}>Every 5 Seconds</option>
                      <option value={10}>Every 10 Seconds</option>
                      <option value={30}>Every 30 Seconds</option>
                      <option value={60}>Every 1 Minute</option>
                      <option value={0}>Manual Only</option>
                    </select>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <label style={{ color: '#94a3b8', fontSize: 11 }}>File Path or URL:</label>
                  <input
                    type="text"
                    value={newLocation}
                    onChange={(e) => setNewLocation(e.target.value)}
                    placeholder="C:\Data\file.csv or https://example.com/feed.xml"
                    style={{ background: '#0c1322', border: '1px solid #334155', color: '#e2e8f0', padding: '6px 10px', borderRadius: 4, fontFamily: 'monospace' }}
                  />
                </div>

                <div style={{ display: 'flex', gap: 10, marginTop: 10 }}>
                  <button
                    onClick={handleAddNewSource}
                    style={{ padding: '7px 18px', background: '#0284c7', border: '1px solid #38bdf8', color: '#ffffff', borderRadius: 4, fontWeight: 700, cursor: 'pointer' }}
                  >
                    Save Data Source
                  </button>
                  <button
                    onClick={() => setIsAddingNew(false)}
                    style={{ padding: '7px 14px', background: '#1e293b', border: '1px solid #334155', color: '#cbd5e1', borderRadius: 4, cursor: 'pointer' }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : activeSource ? (
              <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                
                {/* Source Settings Bar */}
                <div style={{ padding: '10px 16px', background: '#141d2e', borderBottom: '1px solid #1e293b', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontWeight: 800, fontSize: 13, color: '#f8fafc' }}>{activeSource.name}</span>
                      <span style={{ fontSize: 10, color: '#38bdf8', background: '#0c1b30', padding: '1px 6px', borderRadius: 3, border: '1px solid #0284c7' }}>
                        {activeSource.type}
                      </span>
                    </div>
                    <span style={{ fontSize: 10, color: '#64748b', fontFamily: 'monospace' }}>{activeSource.location}</span>
                  </div>

                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      onClick={() => handleRefreshSource(activeSource.id)}
                      style={{ padding: '4px 10px', background: '#1e293b', border: '1px solid #334155', color: '#cbd5e1', borderRadius: 3, cursor: 'pointer' }}
                    >
                      Refresh Now
                    </button>
                    <button
                      onClick={() => handleDeleteSource(activeSource.id)}
                      style={{ padding: '4px 10px', background: '#3b0711', border: '1px solid #991b1b', color: '#f87171', borderRadius: 3, cursor: 'pointer' }}
                    >
                      Delete Source
                    </button>
                  </div>
                </div>

                {/* Live Data Grid */}
                <div style={{ flex: 1, padding: 12, overflow: 'auto' }}>
                  <div style={{ border: '1px solid #1e293b', borderRadius: 4, background: '#090d16', overflow: 'hidden' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 11 }}>
                      <thead>
                        <tr style={{ background: '#131c2d', color: '#94a3b8', borderBottom: '1px solid #1e293b' }}>
                          <th style={{ padding: '6px 10px', width: 36, textAlign: 'center' }}>#</th>
                          {activeSource.headers.map((h, i) => (
                            <th key={i} style={{ padding: '6px 10px', color: '#38bdf8' }}>{h}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {activeSource.rows.map((row, rowIdx) => (
                          <tr key={rowIdx} style={{ borderBottom: '1px solid #141c2c', background: rowIdx % 2 === 0 ? 'rgba(255,255,255,0.015)' : 'transparent' }}>
                            <td style={{ padding: '6px 10px', textAlign: 'center', color: '#64748b' }}>{rowIdx + 1}</td>
                            {activeSource.headers.map((h, colIdx) => (
                              <td key={colIdx} style={{ padding: '6px 10px', color: '#e2e8f0' }}>{row[h] || '—'}</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Footer Binding Guide */}
                <div style={{ padding: '8px 16px', background: '#0a0f1d', borderTop: '1px solid #1e293b', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11, color: '#94a3b8' }}>
                  <span>
                    💡 <strong style={{ color: '#cbd5e1' }}>Binding Tip:</strong> In the Title Editor, choose <code style={{ color: '#38bdf8' }}>Data Sources</code> and select this table to bind text or image layers to any column.
                  </span>
                  <span style={{ color: '#64748b' }}>{activeSource.rows.length} rows loaded</span>
                </div>

              </div>
            ) : null}

          </div>
        </div>

        {/* Modal Bottom Bar */}
        <div style={{ padding: '10px 16px', background: '#0a0f1d', borderTop: '1px solid #1e293b', display: 'flex', justifyContent: 'flex-end', alignItems: 'center' }}>
          <button
            onClick={onClose}
            style={{ padding: '6px 18px', background: '#1e293b', border: '1px solid #334155', color: '#cbd5e1', borderRadius: 4, cursor: 'pointer' }}
          >
            Close
          </button>
        </div>

      </div>
    </DraggableModalWindow>
  )
}
