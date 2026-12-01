/**
 * Gemeinsame Audio-Reaktiv-Konfiguration für Bilder UND den Farb-/Gradient-
 * Hintergrund: Default-Struktur, Presets sowie (De-)Serialisierung.
 *
 * Die Struktur entspricht `fotoSettings.audioReactive` eines Canvas-Bildes,
 * damit Panel (AudioReactivePanel) und Engine (calculateEffectValue /
 * canvasManager._getAudioReactiveValues) für beide Ziele identisch arbeiten.
 *
 * @module audio/audioReactiveConfig
 */
import { EFFECT_NAMES } from './AudioReactiveEffects'
import { migrateVintageFilm } from './vintageFilm'

/** Einstellung eines einzelnen Effekts (Texte haben zusätzliche Felder, z. B. minimum/ease) */
export interface AudioReactiveEffectConfig {
  enabled: boolean
  intensity: number
  /** eigene Audio-Quelle (null = Master-Quelle) */
  source: string | null
  [extra: string]: unknown
}

/** Audio-Reaktiv-Konfiguration (Bild, Hintergrund, Kachel, Text, Lauftext) */
export interface AudioReactiveConfig {
  enabled: boolean
  source: string
  smoothing: number
  easing: string
  phase: number
  beatBoost: number
  gain: number
  effects: Record<string, AudioReactiveEffectConfig>
}

/** Text-Extras: Threshold-Gate und explizites Attack/Release */
export interface TextAudioReactiveConfig extends AudioReactiveConfig {
  threshold: number
  attack: number
  release: number
}

/** Preset-Eintrag (nur gesetzte Master-Werte, Effekte mit Intensität) */
export interface AudioReactivePreset {
  effects: Record<string, { enabled: boolean; intensity: number }>
  source?: string
  easing?: string
  beatBoost?: number
  smoothing?: number
}

type Loose = Record<string, unknown>

/** Standard-Intensitäten pro Effekt (identisch zu fotoManager.defaultSettings). */
export const DEFAULT_EFFECT_INTENSITIES: Readonly<Record<string, number>> = Object.freeze({
  hue: 80,
  brightness: 80,
  saturation: 80,
  scale: 80,
  glow: 80,
  border: 80,
  blur: 50,
  rotation: 50,
  shake: 50,
  bounce: 50,
  swing: 50,
  orbit: 50,
  figure8: 50,
  wave: 50,
  spiral: 50,
  float: 50,
  contrast: 60,
  grayscale: 80,
  sepia: 70,
  invert: 50,
  skew: 40,
  strobe: 70,
  chromatic: 60,
  perspective: 50,
  beatPulse: 70,
  zoomPunch: 70,
  bpmPulse: 60,
  freqSplit: 60,
  vignettePulse: 60,
  beatFlip: 80,
  colorStrobe: 70,
  impulseShake: 70,
  filmFade: 70,
  filmGrain: 70,
  filmScratches: 70,
  filmDust: 70,
  filmFlicker: 70,
  filmVignette: 70,
  filmWeave: 70,
  // Nur Hintergrund (Gradient)
  gradientPulse: 80,
  gradientRotation: 80,
})

/** Zusätzliche, nur für den Gradient-Hintergrund verfügbare Effekte. */
export const GRADIENT_EFFECT_NAMES = Object.freeze(['gradientPulse', 'gradientRotation'])

/**
 * Effekte, die auf einer Kachel OHNE Bild/Video sichtbar wirken. Eine reine
 * Farbkachel ist eine geclippte, gefüllte Fläche: Skalierung, Bewegung, Glow
 * (Schatten außerhalb des Clips), Weichzeichnen und Chromatik bleiben dort
 * unsichtbar – nur Farbfilter, Blitz, Rahmen, Vignette und Farb-Strobe wirken.
 */
export const TILE_COLOR_ONLY_EFFECT_NAMES = Object.freeze([
  'hue',
  'brightness',
  'saturation',
  'contrast',
  'grayscale',
  'sepia',
  'invert',
  'strobe',
  'border',
  'vignettePulse',
  'colorStrobe',
])

/**
 * Liefert die für eine Kachel sinnvollen Effekte.
 * @param {boolean} hasMedia - Kachel enthält ein Bild oder Video
 * @returns {readonly string[]}
 */
export function tileEffectNames(hasMedia: boolean): readonly string[] {
  return hasMedia ? EFFECT_NAMES : TILE_COLOR_ONLY_EFFECT_NAMES
}

// ─── Texte ───────────────────────────────────────────────────────────────────

/**
 * Bild-Effekte, die der Text-Renderer beherrscht. Nicht enthalten, weil es
 * dafür ein Text-Pendant gibt oder sie auf Text nicht wirken:
 * perspective → perspective3d, border → strokeWidth, chromatic → rgbGlitch,
 * vignettePulse (nur Flächen).
 */
export const TEXT_SHARED_EFFECT_NAMES = Object.freeze([
  'hue',
  'brightness',
  'saturation',
  'contrast',
  'grayscale',
  'sepia',
  'invert',
  'blur',
  'scale',
  'rotation',
  'skew',
  'freqSplit',
  'glow',
  'strobe',
  'shake',
  'bounce',
  'swing',
  'orbit',
  'figure8',
  'wave',
  'spiral',
  'float',
  'beatPulse',
  'zoomPunch',
  'bpmPulse',
  'beatFlip',
  'colorStrobe',
  'impulseShake',
])

/** Nur für Texte verfügbare Effekte (eigene Kategorie im Panel). */
export const TEXT_ONLY_EFFECT_NAMES = Object.freeze([
  'opacity',
  'letterSpacing',
  'strokeWidth',
  'rgbGlitch',
  'perspective3d',
  'elastic',
])

export const TEXT_EFFECT_NAMES = Object.freeze([
  ...TEXT_SHARED_EFFECT_NAMES,
  ...TEXT_ONLY_EFFECT_NAMES,
])

/** Text-spezifische Reaktions-Presets (Master-Werte, keine Effekte). */
export const TEXT_REACTION_PRESETS: Readonly<
  Record<
    string,
    { threshold: number; attack: number; release: number; smoothing: number; beatBoost: number }
  >
> = Object.freeze({
  punchy: { threshold: 10, attack: 95, release: 70, smoothing: 20, beatBoost: 1.6 },
  smooth: { threshold: 5, attack: 50, release: 30, smoothing: 70, beatBoost: 1.0 },
  subtle: { threshold: 15, attack: 60, release: 40, smoothing: 60, beatBoost: 1.2 },
  extreme: { threshold: 0, attack: 100, release: 85, smoothing: 10, beatBoost: 2.2 },
})

/** Text-spezifische Master-Defaults (Threshold-Gate, explizites Attack/Release). */
export const TEXT_REACTION_DEFAULTS = Object.freeze({ threshold: 0, attack: 90, release: 50 })

/**
 * Erzeugt eine Text-Audio-Reaktiv-Konfiguration: gemeinsame Struktur plus
 * Text-Extras (threshold/attack/release, Blinken mit minimum/ease).
 * @param {object} [overrides] - z. B. { enabled, source, smoothing }
 */
export function createTextAudioReactiveConfig(
  overrides: Partial<TextAudioReactiveConfig> = {},
): TextAudioReactiveConfig {
  const ar = createAudioReactiveConfig(TEXT_EFFECT_NAMES)
  // Alle Namen stammen aus TEXT_EFFECT_NAMES → Effekte existieren
  for (const name of TEXT_ONLY_EFFECT_NAMES) effectOf(ar, name).intensity = 80
  effectOf(ar, 'opacity').minimum = 0
  effectOf(ar, 'opacity').ease = false
  return { ...ar, ...TEXT_REACTION_DEFAULTS, ...overrides }
}

/**
 * Ergänzt eine (alte/unvollständige) Text-Konfiguration in-place um alle
 * fehlenden Master-Felder und Effekte. Vorhandene Werte bleiben erhalten.
 * @param {object|null|undefined} ar
 * @returns {object} die vervollständigte Konfiguration (neu, falls `ar` leer war)
 */
export function ensureTextAudioReactive(input: unknown): TextAudioReactiveConfig {
  const base = createTextAudioReactiveConfig()
  if (!input || typeof input !== 'object') return base
  fillMissing(input as Loose, base)
  return input as TextAudioReactiveConfig
}

/**
 * Ergänzt `ar` in-place um fehlende Master-Felder und Effekte aus `base`
 * (gemeinsamer Teil von ensureTextAudioReactive und ensureAudioReactiveConfig).
 */
function fillMissing(ar: Loose, base: AudioReactiveConfig): void {
  for (const [key, value] of Object.entries(base)) {
    if (key === 'effects') continue
    if (ar[key] === undefined) ar[key] = value
  }
  if (!ar.effects || typeof ar.effects !== 'object') ar.effects = {}
  // früherer Sammel-Effekt „Analogfilm“ → Einzel-Effekte
  migrateVintageFilm(ar.effects)
  const effects = ar.effects as Record<string, Loose | undefined>
  for (const [name, fx] of Object.entries(base.effects)) {
    const existing = effects[name]
    if (!existing) {
      effects[name] = { ...fx }
    } else {
      for (const [k, v] of Object.entries(fx)) {
        if (existing[k] === undefined) existing[k] = v
      }
    }
  }
}

// ─── Lauftext (Ticker) ───────────────────────────────────────────────────────

/** Bild-Effekte, die der Lauftext-Renderer darstellt (ohne Fläche-/Bild-Effekte). */
export const TICKER_SHARED_EFFECT_NAMES = Object.freeze([
  'hue',
  'brightness',
  'saturation',
  'contrast',
  'grayscale',
  'sepia',
  'invert',
  'blur',
  'scale',
  'rotation',
  'skew',
  'freqSplit',
  'glow',
  'strobe',
  'shake',
  'bounce',
  'swing',
  'orbit',
  'figure8',
  'wave',
  'spiral',
  'float',
  'beatPulse',
  'zoomPunch',
  'bpmPulse',
  'beatFlip',
  'colorStrobe',
  'impulseShake',
])

/** Nur für den Lauftext: Tempo (Laufgeschwindigkeit pulsiert) und Deckkraft (Blitzen). */
export const TICKER_ONLY_EFFECT_NAMES = Object.freeze(['tempo', 'opacity'])

export const TICKER_EFFECT_NAMES = Object.freeze([
  ...TICKER_SHARED_EFFECT_NAMES,
  ...TICKER_ONLY_EFFECT_NAMES,
])

/** Erzeugt die Lauftext-Konfiguration (alles aus). */
export function createTickerAudioReactiveConfig(): AudioReactiveConfig {
  const ar = createAudioReactiveConfig(TICKER_EFFECT_NAMES)
  effectOf(ar, 'tempo').intensity = 60
  effectOf(ar, 'opacity').intensity = 60
  return ar
}

/**
 * Überführt die alten Lauftext-Felder (reactMode, beatIntensity, audioLevel)
 * in die gemeinsame Konfiguration: der gewählte Modus wird zum aktivierten
 * Effekt, Beat-Stärke → Intensität, Audio-Pegel → Gain.
 * @param {{reactMode?: string, beatIntensity?: number, audioLevel?: number, audioReactive?: boolean}} legacy
 */
export function migrateLegacyTickerAudio(
  legacy: {
    reactMode?: string
    beatIntensity?: number
    audioLevel?: number
    audioReactive?: boolean
  } = {},
): AudioReactiveConfig {
  const ar = createTickerAudioReactiveConfig()
  ar.enabled = Boolean(legacy.audioReactive)
  ar.gain = Math.max(0, Math.min(2, (legacy.audioLevel ?? 100) / 100))
  ar.source = 'bassOnset' // bisher: Beat-Erkennung auf dem Bass
  const mode = legacy.reactMode || 'tempo'
  const effect = ar.effects[mode]
  if (effect) {
    effect.enabled = true
    effect.intensity = Math.max(0, Math.min(100, legacy.beatIntensity ?? 60))
  }
  return ar
}

/** Alle Effekte des Hintergrund-Panels: Bild-Effekte + Gradient-Effekte. */
export const BACKGROUND_EFFECT_NAMES = Object.freeze([...EFFECT_NAMES, ...GRADIENT_EFFECT_NAMES])

/**
 * Erzeugt eine frische Audio-Reaktiv-Konfiguration (alles deaktiviert).
 * @param {readonly string[]} [effectNames=EFFECT_NAMES]
 * @returns {{enabled:boolean, source:string, smoothing:number, easing:string, phase:number, beatBoost:number, gain:number, effects:Record<string,{enabled:boolean,intensity:number,source:string|null}>}}
 */
export function createAudioReactiveConfig(
  effectNames: readonly string[] = EFFECT_NAMES,
): AudioReactiveConfig {
  const effects: Record<string, AudioReactiveEffectConfig> = {}
  for (const name of effectNames) {
    effects[name] = {
      enabled: false,
      intensity: DEFAULT_EFFECT_INTENSITIES[name] ?? 80,
      source: null,
    }
  }
  return {
    enabled: false,
    source: 'bass',
    smoothing: 50,
    easing: 'linear',
    phase: 0,
    beatBoost: 1.0,
    gain: 1.0,
    effects,
  }
}

/**
 * Ergänzt eine (alte/unvollständige) Konfiguration in-place um alle fehlenden
 * Master-Felder und Effekte der angegebenen Effektliste. Vorhandene Werte
 * bleiben erhalten; Effekte ohne `source` erhalten `source: null`.
 * @param {object|null|undefined} ar
 * @param {readonly string[]} [effectNames=EFFECT_NAMES]
 * @returns {object} die vervollständigte Konfiguration (neu, falls `ar` leer war)
 */
export function ensureAudioReactiveConfig(
  input: unknown,
  effectNames: readonly string[] = EFFECT_NAMES,
): AudioReactiveConfig {
  const base = createAudioReactiveConfig(effectNames)
  if (!input || typeof input !== 'object') return base
  fillMissing(input as Loose, base)
  return input as AudioReactiveConfig
}

/** Effekt einer Konfiguration, dessen Existenz der Aufrufer sicherstellt */
function effectOf(ar: AudioReactiveConfig, name: string): AudioReactiveEffectConfig {
  return ar.effects[name] as AudioReactiveEffectConfig
}

/** Presets (identisch für Bilder und Hintergrund). */
export const AUDIO_REACTIVE_PRESETS: Readonly<Record<string, AudioReactivePreset>> = Object.freeze({
  pulse: {
    effects: { scale: { enabled: true, intensity: 70 }, glow: { enabled: true, intensity: 80 } },
    source: 'bass',
    easing: 'easeOut',
    beatBoost: 1.5,
    smoothing: 60,
  },
  dance: {
    effects: {
      bounce: { enabled: true, intensity: 60 },
      swing: { enabled: true, intensity: 50 },
      rotation: { enabled: true, intensity: 30 },
    },
    source: 'mid',
    easing: 'bounce',
    beatBoost: 1.3,
    smoothing: 40,
  },
  shake: {
    effects: { shake: { enabled: true, intensity: 80 }, scale: { enabled: true, intensity: 40 } },
    source: 'bass',
    easing: 'punch',
    beatBoost: 2.0,
    smoothing: 20,
  },
  glow: {
    effects: {
      glow: { enabled: true, intensity: 90 },
      brightness: { enabled: true, intensity: 50 },
      hue: { enabled: true, intensity: 30 },
    },
    source: 'volume',
    easing: 'easeInOut',
    beatBoost: 1.0,
    smoothing: 70,
  },
  strobe: {
    effects: { strobe: { enabled: true, intensity: 85 }, invert: { enabled: true, intensity: 60 } },
    source: 'bass',
    easing: 'linear',
    beatBoost: 2.5,
    smoothing: 10,
  },
  glitch: {
    effects: {
      chromatic: { enabled: true, intensity: 75 },
      skew: { enabled: true, intensity: 50 },
      shake: { enabled: true, intensity: 40 },
    },
    source: 'bass',
    easing: 'elastic',
    beatBoost: 2.0,
    smoothing: 25,
  },
  rhythm: {
    effects: {
      beatPulse: { enabled: true, intensity: 80 },
      glow: { enabled: true, intensity: 55 },
    },
    source: 'bass',
    easing: 'easeOut',
    beatBoost: 1.2,
    smoothing: 35,
  },
  vintage: {
    effects: {
      filmFade: { enabled: true, intensity: 75 },
      filmGrain: { enabled: true, intensity: 75 },
      filmScratches: { enabled: true, intensity: 75 },
      filmDust: { enabled: true, intensity: 75 },
      filmFlicker: { enabled: true, intensity: 75 },
      filmVignette: { enabled: true, intensity: 75 },
      filmWeave: { enabled: true, intensity: 75 },
    },
    source: 'volume',
    easing: 'easeOut',
    beatBoost: 1.4,
    smoothing: 40,
  },
})

/** Preset-Liste für die UI (Reihenfolge = Anzeige). */
export const AUDIO_REACTIVE_PRESET_LIST = Object.freeze([
  { id: 'pulse', name: 'Pulse', icon: '💓' },
  { id: 'dance', name: 'Dance', icon: '💃' },
  { id: 'shake', name: 'Shake', icon: '🎸' },
  { id: 'glow', name: 'Glow', icon: '✨' },
  { id: 'strobe', name: 'Strobe', icon: '⚡' },
  { id: 'glitch', name: 'Glitch', icon: '🔥' },
  { id: 'rhythm', name: 'Rhythm', icon: '🥁' },
  { id: 'vintage', name: 'Vintage', icon: '🎞️' },
])

/**
 * Wendet ein Preset in-place auf eine Konfiguration an: alle Effekte aus,
 * dann Preset-Effekte und Master-Werte setzen.
 * @param {object} ar - Konfiguration (wird mutiert)
 * @param {string} presetName
 * @returns {boolean} false, wenn das Preset unbekannt ist (ar bleibt unverändert)
 */
export function applyAudioReactivePreset(
  ar: AudioReactiveConfig | null | undefined,
  presetName: string,
): boolean {
  // Nur eigene Presets (kein Zugriff auf Object.prototype-Schlüssel)
  const preset = Object.prototype.hasOwnProperty.call(AUDIO_REACTIVE_PRESETS, presetName)
    ? AUDIO_REACTIVE_PRESETS[presetName]
    : undefined
  if (!ar || !ar.effects || !preset) return false

  for (const fx of Object.values(ar.effects)) fx.enabled = false

  // Wie bisher: nicht gesetzte Preset-Werte werden zu undefined (Engine nutzt dann Standards)
  const target = ar as unknown as Loose
  ar.enabled = true
  target.source = preset.source
  target.easing = preset.easing
  target.beatBoost = preset.beatBoost
  target.smoothing = preset.smoothing

  for (const [name, cfg] of Object.entries(preset.effects)) {
    const fx = ar.effects[name]
    if (fx) {
      fx.enabled = cfg.enabled
      fx.intensity = cfg.intensity
    }
  }
  return true
}

/**
 * Schreibt eine (einfache, evtl. unvollständige) Konfiguration in-place auf
 * `ar` zurück. Fehlende Effekte werden deaktiviert, unbekannte ignoriert.
 * @param {object} ar - Zielkonfiguration (wird mutiert)
 * @param {object|null|undefined} cfg
 */
export function assignAudioReactiveConfig(
  ar: AudioReactiveConfig | null | undefined,
  input: unknown,
): void {
  if (!ar || !input) return
  const cfg = input as Partial<Omit<AudioReactiveConfig, 'effects'>> & {
    effects?: Record<string, Partial<AudioReactiveEffectConfig> | null | undefined>
  }
  ar.enabled = cfg.enabled ?? false
  if (cfg.source !== undefined) ar.source = cfg.source
  if (cfg.easing !== undefined) ar.easing = cfg.easing
  if (cfg.beatBoost !== undefined) ar.beatBoost = cfg.beatBoost
  if (cfg.smoothing !== undefined) ar.smoothing = cfg.smoothing
  if (cfg.phase !== undefined) ar.phase = cfg.phase
  if (cfg.gain !== undefined) ar.gain = cfg.gain
  for (const [name, fx] of Object.entries(ar.effects)) {
    const src = cfg.effects?.[name]
    if (src) {
      fx.enabled = src.enabled ?? false
      if (src.intensity !== undefined) fx.intensity = src.intensity
      fx.source = src.source ?? null
    } else {
      fx.enabled = false
    }
  }
}

/**
 * Tiefe, reaktivitätsfreie Kopie einer Konfiguration.
 * @param {object} ar
 * @returns {object}
 */
export function cloneAudioReactiveConfig<T extends object>(ar: T): T {
  return JSON.parse(JSON.stringify(ar))
}

// ─── Hintergrund: Snapshot-/Preset-Format ────────────────────────────────────
// Canvas-Presets und Beat-Marker-Snapshots speichern die Hintergrund-Audio-
// Einstellungen flach (`bgAudioEnabled`, `bgAudioSource`, …, `bgEffects`).
// Das Format bleibt rückwärtskompatibel: alte Snapshots enthalten nur wenige
// Effekte und keine Easing/Beat-Boost/Phase/Gain-Felder.

/** Hintergrund-Konfiguration → flache Felder für Preset/Snapshot */
export function serializeBackgroundAudio(ar: AudioReactiveConfig) {
  const effects: Record<string, { enabled: boolean; intensity: number; source?: string }> = {}
  for (const [name, fx] of Object.entries(ar.effects || {})) {
    effects[name] = {
      enabled: Boolean(fx.enabled),
      intensity: fx.intensity,
      ...(fx.source ? { source: fx.source } : {}),
    }
  }
  return {
    bgAudioEnabled: Boolean(ar.enabled),
    bgAudioSource: ar.source || 'bass',
    bgAudioSmoothing: ar.smoothing ?? 50,
    bgAudioEasing: ar.easing || 'linear',
    bgAudioBeatBoost: ar.beatBoost ?? 1.0,
    bgAudioPhase: ar.phase ?? 0,
    bgAudioGain: ar.gain ?? 1.0,
    bgEffects: effects,
  }
}

/**
 * Übernimmt flache Snapshot-/Preset-Felder in-place in eine Hintergrund-
 * Konfiguration. Nicht enthaltene Effekte werden deaktiviert (Intensität bleibt).
 * @param {object} ar - Zielkonfiguration (wird mutiert)
 * @param {object|null|undefined} snapshot
 */
export interface BackgroundAudioSnapshot {
  bgAudioEnabled?: boolean
  bgAudioSource?: string
  bgAudioSmoothing?: number
  bgAudioEasing?: string
  bgAudioBeatBoost?: number
  bgAudioPhase?: number
  bgAudioGain?: number
  bgEffects?: Record<
    string,
    { enabled?: boolean; intensity?: number | null; source?: string | null } | null | undefined
  >
}

export function applyBackgroundAudioSnapshot(
  ar: AudioReactiveConfig,
  snapshot: BackgroundAudioSnapshot | null | undefined,
): void {
  const s: BackgroundAudioSnapshot = snapshot || {}
  ar.enabled = Boolean(s.bgAudioEnabled)
  ar.source = s.bgAudioSource || 'bass'
  ar.smoothing = s.bgAudioSmoothing ?? 50
  ar.easing = s.bgAudioEasing || 'linear'
  ar.beatBoost = s.bgAudioBeatBoost ?? 1.0
  ar.phase = s.bgAudioPhase ?? 0
  ar.gain = s.bgAudioGain ?? 1.0
  const fx = s.bgEffects || {}
  for (const [name, effect] of Object.entries(ar.effects)) {
    const src = fx[name]
    effect.enabled = Boolean(src?.enabled)
    if (src?.intensity !== undefined && src.intensity !== null) {
      effect.intensity = src.intensity
    }
    effect.source = src?.source || null
  }
}
