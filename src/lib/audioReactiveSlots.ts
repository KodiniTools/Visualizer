/**
 * Speicherplätze für die Audio-Reaktiv-Einstellungen von Bildern
 * („Speichern“ / „Anwenden“ im Fenster „Audio-Reaktiv (Bild)“).
 *
 * Abgelegt im localStorage des Browsers. Der frühere einzelne Speicherplatz
 * (`visualizer_audioReactivePreset`) wird beim ersten Lesen als Platz 1
 * übernommen und bleibt unverändert liegen.
 */
import type { AudioReactiveConfig } from './audio/audioReactiveConfig'

export const AUDIO_SLOT_COUNT = 5
export const AUDIO_SLOTS_KEY = 'visualizer_audioReactiveSlots'
export const LEGACY_AUDIO_SLOT_KEY = 'visualizer_audioReactivePreset'

export interface AudioSlotState {
  /** Gewählter Platz, 0-basiert */
  selected: number
  /** Immer AUDIO_SLOT_COUNT Einträge; null = leer */
  slots: (AudioReactiveConfig | null)[]
}

const isConfig = (v: unknown): v is AudioReactiveConfig =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

const clampSlot = (n: unknown): number =>
  typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < AUDIO_SLOT_COUNT ? n : 0

function emptyState(): AudioSlotState {
  return { selected: 0, slots: Array.from({ length: AUDIO_SLOT_COUNT }, () => null) }
}

function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : null
  } catch (e) {
    console.warn('⚠️ Konnte Audio-Reaktiv Speicherplätze nicht laden:', e)
    return null
  }
}

/** Liest die Speicherplätze; fehlerhafte oder fehlende Daten ergeben leere Plätze. */
export function loadAudioSlots(): AudioSlotState {
  const state = emptyState()
  const stored = readJson(AUDIO_SLOTS_KEY) as Partial<AudioSlotState> | null
  if (stored && Array.isArray(stored.slots)) {
    stored.slots.slice(0, AUDIO_SLOT_COUNT).forEach((cfg, i) => {
      state.slots[i] = isConfig(cfg) ? cfg : null
    })
    state.selected = clampSlot(stored.selected)
    return state
  }
  const legacy = readJson(LEGACY_AUDIO_SLOT_KEY)
  if (isConfig(legacy)) state.slots[0] = legacy
  return state
}

/** Schreibt die Speicherplätze; false, wenn der Browser-Speicher nicht verfügbar ist. */
export function saveAudioSlots(state: AudioSlotState): boolean {
  try {
    localStorage.setItem(AUDIO_SLOTS_KEY, JSON.stringify(state))
    return true
  } catch (e) {
    console.warn('⚠️ Konnte nicht in localStorage speichern:', e)
    return false
  }
}
