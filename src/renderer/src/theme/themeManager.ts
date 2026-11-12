import { useEffect, useState } from 'react'

export type ThemeMode = 'dark' | 'light'
export type ThemeId = 'studio-dark' | 'midnight' | 'graphite' | 'studio-light'
export type ColorSchemeId = 'default' | 'ocean' | 'forest' | 'sunset' | 'minimal' | 'custom'

export interface ThemeTokens {
  bg: string; window: string; sidebar: string; panel: string; panelRaised: string; surface: string; surfaceHover: string; surfaceActive: string
  border: string; borderSubtle: string; borderFocus: string; primary: string; primaryHover: string; primaryPressed: string; cyan: string; teal: string; orange: string
  text: string; textSecondary: string; muted: string; textDisabled: string
  preview: string; program: string; live: string; recording: string; ready: string; warning: string; error: string; info: string
  audioNormal: string; audioWarning: string; audioPeak: string; overlayBg: string; overlayBorder: string; selection: string; tooltipBg: string; popupBg: string; disabledBg: string
  radiusSm: string; radiusMd: string; radiusLg: string; motionFast: string; motionNormal: string; motionSlow: string
}

export interface ThemeDefinition { id: ThemeId; name: string; description: string; mode: ThemeMode; tokens: ThemeTokens }
const operational = (preview: string, program: string) => ({ preview, program, live: program, recording: program, ready: '#25D39B', warning: '#FFB347', error: program, info: '#168BFF', audioNormal: '#25D39B', audioWarning: '#FFB347', audioPeak: program })
const createTokens = (v: Omit<ThemeTokens, 'preview' | 'program' | 'live' | 'recording' | 'ready' | 'warning' | 'error' | 'info' | 'audioNormal' | 'audioWarning' | 'audioPeak' | 'selection' | 'tooltipBg' | 'popupBg' | 'disabledBg' | 'radiusSm' | 'radiusMd' | 'radiusLg' | 'motionFast' | 'motionNormal' | 'motionSlow'>, preview: string, program: string): ThemeTokens => ({ ...v, ...operational(preview, program), selection: v.surfaceActive, tooltipBg: v.sidebar, popupBg: v.panelRaised, disabledBg: v.panel, radiusSm: '5px', radiusMd: '8px', radiusLg: '12px', motionFast: '120ms', motionNormal: '180ms', motionSlow: '280ms' })
type BaseTokens = Omit<ThemeTokens, 'preview' | 'program' | 'live' | 'recording' | 'ready' | 'warning' | 'error' | 'info' | 'audioNormal' | 'audioWarning' | 'audioPeak' | 'selection' | 'tooltipBg' | 'popupBg' | 'disabledBg' | 'radiusSm' | 'radiusMd' | 'radiusLg' | 'motionFast' | 'motionNormal' | 'motionSlow'>
const dark = (v: BaseTokens): BaseTokens => v

export const BUILT_IN_THEMES: ThemeDefinition[] = [
  { id: 'studio-dark', name: 'Studio Dark', description: 'OpenMix neutral charcoal console', mode: 'dark', tokens: createTokens(dark({ bg: '#0B0D10', window: '#111418', sidebar: '#15181C', panel: '#1B1F24', panelRaised: '#23282F', surface: '#2A3038', surfaceHover: '#343B44', surfaceActive: '#303A45', border: '#414952', borderSubtle: '#2B3138', borderFocus: '#16D9E3', primary: '#168BFF', primaryHover: '#0874E8', primaryPressed: '#075BC0', cyan: '#16D9E3', teal: '#19C6A3', orange: '#FF9B45', text: '#F3F7FC', textSecondary: '#CBD5E1', muted: '#94A3B8', textDisabled: '#64748B', overlayBg: '#15181C', overlayBorder: '#414952' }), '#16D9E3', '#F04452') },
  { id: 'midnight', name: 'Midnight', description: 'Near-black broadcast control-room palette', mode: 'dark', tokens: createTokens(dark({ bg: '#07090B', window: '#0D1013', sidebar: '#111417', panel: '#171B1F', panelRaised: '#1E242A', surface: '#252B31', surfaceHover: '#30373F', surfaceActive: '#29343E', border: '#3A424B', borderSubtle: '#242A30', borderFocus: '#38BDF8', primary: '#6366F1', primaryHover: '#4F46E5', primaryPressed: '#4338CA', cyan: '#38BDF8', teal: '#19C6A3', orange: '#FF9B45', text: '#F8FAFC', textSecondary: '#CBD5E1', muted: '#94A3B8', textDisabled: '#64748B', overlayBg: '#111417', overlayBorder: '#3A424B' }), '#38BDF8', '#FB7185') },
  { id: 'graphite', name: 'Graphite', description: 'Neutral low-distraction control-room palette', mode: 'dark', tokens: createTokens(dark({ bg: '#14181E', window: '#1A1F26', sidebar: '#1B2027', panel: '#20252D', panelRaised: '#252C35', surface: '#2B323C', surfaceHover: '#374151', surfaceActive: '#24415F', border: '#3F4A59', borderSubtle: '#303842', borderFocus: '#22D3EE', primary: '#60A5FA', primaryHover: '#3B82F6', primaryPressed: '#2563EB', cyan: '#22D3EE', teal: '#19C6A3', orange: '#FF9B45', text: '#F3F4F6', textSecondary: '#D1D5DB', muted: '#9CA3AF', textDisabled: '#6B7280', overlayBg: '#1B2027', overlayBorder: '#3F4A59' }), '#22D3EE', '#F87171') },
  { id: 'studio-light', name: 'Studio Light', description: 'Bright daytime production workspace with crisp high contrast', mode: 'light', tokens: createTokens(dark({ bg: '#F1F5F9', window: '#FFFFFF', sidebar: '#F8FAFC', panel: '#FFFFFF', panelRaised: '#F8FAFC', surface: '#FFFFFF', surfaceHover: '#F1F5F9', surfaceActive: '#DBEAFE', border: '#CBD5E1', borderSubtle: '#E2E8F0', borderFocus: '#0284C7', primary: '#0284C7', primaryHover: '#0369A1', primaryPressed: '#075985', cyan: '#0284C7', teal: '#0D9488', orange: '#D97706', text: '#0F172A', textSecondary: '#334155', muted: '#475569', textDisabled: '#94A3B8', overlayBg: '#FFFFFF', overlayBorder: '#CBD5E1' }), '#0284C7', '#DC2626') }
]

export interface ColorSchemeDefinition { id: ColorSchemeId; name: string; description: string; primary: string; primaryHover: string; primaryGradient: string; accent: string; accentGradient: string; dotColor1: string; dotColor2: string }
export const THEME_COLOR_SCHEMES: ColorSchemeDefinition[] = [
  { id: 'default', name: 'Default (Dark)', description: 'Original OpenMix Brand Blue & Green', primary: '#06b6f0', primaryHover: '#0284c7', primaryGradient: 'linear-gradient(135deg, #06b6f0 0%, #2563eb 100%)', accent: '#22c55e', accentGradient: 'linear-gradient(135deg, #22c55e 0%, #16a34a 100%)', dotColor1: '#06b6f0', dotColor2: '#22c55e' },
  { id: 'ocean', name: 'Ocean', description: 'Deep Atlantic Blue & Electric Cyan', primary: '#2563eb', primaryHover: '#1d4ed8', primaryGradient: 'linear-gradient(135deg, #2563eb 0%, #06b6f0 100%)', accent: '#06b6f0', accentGradient: 'linear-gradient(135deg, #06b6f0 0%, #0284c7 100%)', dotColor1: '#2563eb', dotColor2: '#06b6f0' },
  { id: 'forest', name: 'Forest', description: 'Brand Emerald & Vibrant Lime Green', primary: '#22c55e', primaryHover: '#16a34a', primaryGradient: 'linear-gradient(135deg, #22c55e 0%, #16a34a 100%)', accent: '#84f23b', accentGradient: 'linear-gradient(135deg, #84f23b 0%, #65a30d 100%)', dotColor1: '#22c55e', dotColor2: '#84f23b' },
  { id: 'sunset', name: 'Sunset', description: 'Amber Orange & Fiery Coral Red', primary: '#f59e0b', primaryHover: '#d97706', primaryGradient: 'linear-gradient(135deg, #f59e0b 0%, #f97316 100%)', accent: '#ef4444', accentGradient: 'linear-gradient(135deg, #ef4444 0%, #dc2626 100%)', dotColor1: '#f59e0b', dotColor2: '#ef4444' },
  { id: 'minimal', name: 'Minimal', description: 'Neutral Slate & Clean Contrast', primary: '#6b7280', primaryHover: '#4b5563', primaryGradient: 'linear-gradient(135deg, #6b7280 0%, #374151 100%)', accent: '#9ca3af', accentGradient: 'linear-gradient(135deg, #9ca3af 0%, #6b7280 100%)', dotColor1: '#6b7280', dotColor2: '#f3f4f6' },
  { id: 'custom', name: 'Custom', description: 'Personalized Custom UI Accent Palette', primary: '#168BFF', primaryHover: '#0874E8', primaryGradient: 'linear-gradient(135deg, #168BFF 0%, #075BC0 100%)', accent: '#19C6A3', accentGradient: 'linear-gradient(135deg, #19C6A3 0%, #0F9D82 100%)', dotColor1: '#168BFF', dotColor2: '#19C6A3' }
]

export interface ThemeConfig { themeId: ThemeId; mode: ThemeMode; colorScheme: ColorSchemeId; customPrimary: string; customAccent: string }
const DEFAULT_CONFIG: ThemeConfig = { themeId: 'studio-dark', mode: 'dark', colorScheme: 'default', customPrimary: '#168BFF', customAccent: '#19C6A3' }
const STORAGE_KEY_THEME = 'openmix_theme_id'; const STORAGE_KEY_MODE = 'openmix_theme_mode'; const STORAGE_KEY_SCHEME = 'openmix_theme_scheme'; const STORAGE_KEY_CUSTOM_PRIMARY = 'openmix_theme_custom_primary'; const STORAGE_KEY_CUSTOM_ACCENT = 'openmix_theme_custom_accent'
export const THEME_CHANGE_EVENT = 'openmix:theme-changed'
const isThemeId = (value: string | null): value is ThemeId => BUILT_IN_THEMES.some((theme) => theme.id === value)
const isMode = (value: string | null): value is ThemeMode => value === 'dark' || value === 'light'
const isScheme = (value: string | null): value is ColorSchemeId => THEME_COLOR_SCHEMES.some((scheme) => scheme.id === value)

export function getStoredThemeConfig(): ThemeConfig {
  if (typeof window === 'undefined' || !window.localStorage) return { ...DEFAULT_CONFIG }
  const storedTheme = localStorage.getItem(STORAGE_KEY_THEME); const themeId = isThemeId(storedTheme) ? storedTheme : DEFAULT_CONFIG.themeId; const definition = BUILT_IN_THEMES.find((theme) => theme.id === themeId) || BUILT_IN_THEMES[0]
  return { themeId, mode: isMode(localStorage.getItem(STORAGE_KEY_MODE)) && !storedTheme ? localStorage.getItem(STORAGE_KEY_MODE)! as ThemeMode : definition.mode, colorScheme: isScheme(localStorage.getItem(STORAGE_KEY_SCHEME)) ? localStorage.getItem(STORAGE_KEY_SCHEME)! as ColorSchemeId : DEFAULT_CONFIG.colorScheme, customPrimary: localStorage.getItem(STORAGE_KEY_CUSTOM_PRIMARY) || DEFAULT_CONFIG.customPrimary, customAccent: localStorage.getItem(STORAGE_KEY_CUSTOM_ACCENT) || DEFAULT_CONFIG.customAccent }
}

const adjustBrightness = (hex: string, percent: number): string => { const num = Number.parseInt(hex.replace('#', ''), 16); if (Number.isNaN(num)) return hex; const channel = (shift: number) => Math.max(0, Math.min(255, ((num >> shift) & 255) + Math.round(2.55 * percent))); return `#${[16, 8, 0].map((shift) => channel(shift).toString(16).padStart(2, '0')).join('')}` }

export function applyTheme(config: ThemeConfig): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement; const body = document.body; const definition = BUILT_IN_THEMES.find((theme) => theme.id === config.themeId) || BUILT_IN_THEMES[0]; const tokens = definition.tokens
  let primary = tokens.primary; let primaryHover = tokens.primaryHover; let primaryPressed = tokens.primaryPressed; let accent = tokens.teal
  const scheme = THEME_COLOR_SCHEMES.find((item) => item.id === config.colorScheme)
  if (config.colorScheme === 'custom') {
    primary = config.customPrimary || primary
    primaryHover = adjustBrightness(primary, -15)
    primaryPressed = adjustBrightness(primary, -25)
    accent = config.customAccent || accent
  } else if (scheme) {
    primary = scheme.primary
    primaryHover = scheme.primaryHover
    primaryPressed = adjustBrightness(primaryHover, -12)
    accent = scheme.accent
  }
  const css: Record<string, string> = {}; Object.entries(tokens).forEach(([key, value]) => { css[`--om-${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}`] = value }); Object.assign(css, { '--om-primary': primary, '--om-primary-hover': primaryHover, '--om-primary-pressed': primaryPressed, '--om-accent': accent, '--om-primary-gradient': `linear-gradient(135deg, ${primary} 0%, ${primaryHover} 100%)`, '--om-accent-gradient': `linear-gradient(135deg, ${accent} 0%, ${adjustBrightness(accent, -15)} 100%)` })
  if (config.mode === 'light') {
    Object.assign(css, {
      '--vmix-bg-app': '#F1F5F9',
      '--vmix-bg-bar': '#E2E8F0',
      '--vmix-bg-panel': '#FFFFFF',
      '--vmix-bg-surface': '#FFFFFF',
      '--vmix-bg-btn': '#FFFFFF',
      '--vmix-bg-btn-hover': '#F1F5F9',
      '--vmix-border': '#CBD5E1',
      '--vmix-border-hover': '#94A3B8',
      '--vmix-border-dark': '#94A3B8',
      '--vmix-text': '#0F172A',
      '--vmix-text-dim': '#334155',
      '--vmix-text-faint': '#475569',
      '--vmix-preview': '#0284C7',
      '--vmix-program': '#DC2626'
    })
  } else {
    Object.assign(css, {
      '--vmix-bg-app': '#0B1120',
      '--vmix-bg-bar': '#101827',
      '--vmix-bg-panel': '#161F30',
      '--vmix-bg-surface': '#1F2937',
      '--vmix-bg-btn': '#1E293B',
      '--vmix-bg-btn-hover': '#334155',
      '--vmix-border': '#334155',
      '--vmix-border-hover': '#475569',
      '--vmix-border-dark': '#1E293B',
      '--vmix-text': '#F3F7FC',
      '--vmix-text-dim': '#CBD5E1',
      '--vmix-text-faint': '#94A3B8',
      '--vmix-preview': '#0284C7',
      '--vmix-program': '#DC2626'
    })
  }
  Object.entries(css).forEach(([name, value]) => root.style.setProperty(name, value))
  // `data-theme` is the mode selector consumed by the stylesheet. Keep the
  // concrete palette available separately so mode and palette cannot drift.
  root.dataset.theme = config.mode
  root.dataset.themeId = config.themeId
  root.dataset.themeMode = config.mode
  body.dataset.theme = config.mode
  body.dataset.themeId = config.themeId
  body.dataset.themeMode = config.mode
  root.classList.toggle('theme-light', config.mode === 'light')
  root.classList.toggle('theme-dark', config.mode === 'dark')
  body.classList.toggle('theme-light', config.mode === 'light')
  body.classList.toggle('theme-dark', config.mode === 'dark')
  try { localStorage.setItem(STORAGE_KEY_THEME, config.themeId); localStorage.setItem(STORAGE_KEY_MODE, config.mode); localStorage.setItem(STORAGE_KEY_SCHEME, config.colorScheme); localStorage.setItem(STORAGE_KEY_CUSTOM_PRIMARY, config.customPrimary); localStorage.setItem(STORAGE_KEY_CUSTOM_ACCENT, config.customAccent) } catch { /* storage may be unavailable */ }
  window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT, { detail: { ...config } }))
}

export function initTheme(): ThemeConfig { const config = getStoredThemeConfig(); applyTheme(config); return config }

export function useTheme() {
  const [config, setConfig] = useState<ThemeConfig>(getStoredThemeConfig)
  useEffect(() => { const handler = (event: Event) => { const detail = (event as CustomEvent<ThemeConfig>).detail; if (detail) setConfig(detail) }; window.addEventListener(THEME_CHANGE_EVENT, handler); return () => window.removeEventListener(THEME_CHANGE_EVENT, handler) }, [])
  const update = (next: ThemeConfig) => { setConfig(next); applyTheme(next) }; const setMode = (mode: ThemeMode) => update({ ...config, themeId: mode === 'light' ? 'studio-light' : 'studio-dark', mode }); const setTheme = (themeId: ThemeId) => { const theme = BUILT_IN_THEMES.find((item) => item.id === themeId) || BUILT_IN_THEMES[0]; update({ ...config, themeId, mode: theme.mode }) }
  return { config, mode: config.mode, themeId: config.themeId, colorScheme: config.colorScheme, themes: BUILT_IN_THEMES, toggleMode: () => setMode(config.mode === 'dark' ? 'light' : 'dark'), setMode, setTheme, setColorScheme: (colorScheme: ColorSchemeId) => update({ ...config, colorScheme }), setCustomColors: (primary: string, accent?: string) => update({ ...config, colorScheme: 'custom', customPrimary: primary, customAccent: accent || config.customAccent }) }
}
