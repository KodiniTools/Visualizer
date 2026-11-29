/**
 * Speicherplätze für die Audio-Reaktiv-Einstellungen von Bildern, Texten und
 * der Hintergrundfarbe („Speichern“ / „Anwenden“ in den Fenstern
 * „Audio-Reaktiv (Bild)“, „Audio-Reaktiv (Text)“ und in der Canvas-Steuerung).
 * Jeder Bereich hat eigene Plätze.
 *
 * Abgelegt im localStorage des Browsers. Der frühere einzelne Speicherplatz
 * (`legacy`-Schlüssel) wird beim ersten Lesen als Platz 1 übernommen und
 * bleibt unverändert liegen.
 */
import type { AudioReactiveConfig } from './audio/audioReactiveConfig'

export const AUDIO_SLOT_COUNT = 5
export const AUDIO_SLOTS_KEY = 'visualizer_audioReactiveSlots'
export const LEGACY_AUDIO_SLOT_KEY = 'visualizer_audioReactivePreset'

/** localStorage-Schlüssel eines Speicherplatz-Satzes */
export interface AudioSlotKeys {
  slots: string
  /** Früherer einzelner Speicherplatz, wird als Platz 1 übernommen */
  legacy: string
}

export const IMAGE_AUDIO_SLOT_KEYS: AudioSlotKeys = Object.freeze({
  slots: AUDIO_SLOTS_KEY,
  legacy: LEGACY_AUDIO_SLOT_KEY,
})
export const TEXT_AUDIO_SLOT_KEYS: AudioSlotKeys = Object.freeze({
  slots: 'visualizer_textAudioReactiveSlots',
  legacy: 'visualizer_audio_effects_preset',
})

export const BACKGROUND_AUDIO_SLOT_KEYS: AudioSlotKeys = Object.freeze({
  slots: 'visualizer_bgAudioReactiveSlots',
  legacy: 'visualizer_bgAudioReactivePreset',
})

export interface AudioSlotState<T extends AudioReactiveConfig = AudioReactiveConfig> {
  /** Gewählter Platz, 0-basiert */
  selected: number
  /** Immer AUDIO_SLOT_COUNT Einträge; null = leer */
  slots: (T | null)[]
}

const isConfig = <T extends AudioReactiveConfig>(v: unknown): v is T =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

const clampSlot = (n: unknown): number =>
  typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < AUDIO_SLOT_COUNT ? n : 0

function emptyState<T extends AudioReactiveConfig>(): AudioSlotState<T> {
  return { selected: 0, slots: Array.from({ length: AUDIO_SLOT_COUNT }, () => null) }
}

function readJson(key: string): unknown {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null
    return raw ? JSON.parse(raw) : null
  } catch (e) {
    console.warn('⚠️ Konnte Audio-Reaktiv Speicherplätze nicht laden:', e)
    return null
  }
}

/** Liest die Speicherplätze; fehlerhafte oder fehlende Daten ergeben leere Plätze. */
export function loadAudioSlots<T extends AudioReactiveConfig = AudioReactiveConfig>(
  keys: AudioSlotKeys = IMAGE_AUDIO_SLOT_KEYS,
): AudioSlotState<T> {
  const state = emptyState<T>()
  const stored = readJson(keys.slots) as Partial<AudioSlotState<T>> | null
  if (stored && Array.isArray(stored.slots)) {
    stored.slots.slice(0, AUDIO_SLOT_COUNT).forEach((cfg, i) => {
      state.slots[i] = isConfig<T>(cfg) ? cfg : null
    })
    state.selected = clampSlot(stored.selected)
    return state
  }
  const legacy = readJson(keys.legacy)
  if (isConfig<T>(legacy)) state.slots[0] = legacy
  return state
}

/** Schreibt die Speicherplätze; false, wenn der Browser-Speicher nicht verfügbar ist. */
export function saveAudioSlots<T extends AudioReactiveConfig>(
  state: AudioSlotState<T>,
  keys: AudioSlotKeys = IMAGE_AUDIO_SLOT_KEYS,
): boolean {
  try {
    localStorage.setItem(keys.slots, JSON.stringify(state))
    return true
  } catch (e) {
    console.warn('⚠️ Konnte nicht in localStorage speichern:', e)
    return false
  }
}
