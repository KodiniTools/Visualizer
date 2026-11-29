import { ref, reactive, computed } from 'vue'
import {
  BACKGROUND_EFFECT_NAMES,
  applyAudioReactivePreset,
  applyBackgroundAudioSnapshot,
  assignAudioReactiveConfig,
  cloneAudioReactiveConfig,
  createAudioReactiveConfig,
} from '../../lib/audio/audioReactiveConfig'
import type {
  AudioReactiveConfig,
  BackgroundAudioSnapshot,
} from '../../lib/audio/audioReactiveConfig'
import {
  AUDIO_SLOT_COUNT,
  BACKGROUND_AUDIO_SLOT_KEYS,
  loadAudioSlots,
  saveAudioSlots,
} from '../../lib/audioReactiveSlots'
import type { CanvasManagerRef } from '../types'

/**
 * Audio-Reaktiv für die Hintergrundfarbe: identische Struktur/Einstellungen
 * wie Bild-Audio-Reaktiv (Master, Presets, alle Effekte mit Intensität +
 * eigener Quelle) plus die beiden Gradient-Effekte. Einzige Quelle der
 * Wahrheit für das Panel.
 */
export function useBgAudioReactive(canvasManager: CanvasManagerRef) {
  const bgAudioReactive = reactive(createAudioReactiveConfig(BACKGROUND_EFFECT_NAMES))
  const activeBgAudioPreset = ref<string | null>(null)
  // Wird bei externen Änderungen (Preset/Snapshot/Anwenden) erhöht, damit das
  // Panel seine DOM-Controls neu einliest.
  const bgAudioRevision = ref(0)
  // Nutzer-Effekte vor dem ersten Preset sichern ("Kein Preset" stellt sie wieder her)
  let bgUserEffectsBackup: AudioReactiveConfig | null = null
  // Speicherplätze für „Speichern“/„Anwenden“ (lib/audioReactiveSlots). Der
  // frühere einzelne Speicherstand landet in Platz 1.
  const bgAudioSlots = ref(loadAudioSlots(BACKGROUND_AUDIO_SLOT_KEYS))
  const selectedBgAudioSlot = computed(() => bgAudioSlots.value.selected)
  const filledBgAudioSlots = computed(() => bgAudioSlots.value.slots.map((cfg) => cfg !== null))
  const savedBgAudioSettings = computed(
    () => bgAudioSlots.value.slots[bgAudioSlots.value.selected] ?? null,
  )
  const hasSavedBgAudioSettings = computed(() => savedBgAudioSettings.value !== null)

  function updateBgAudioReactive() {
    if (!canvasManager.value) return
    // Reaktivitätsfreie Kopie an den Renderer (wird pro Frame gelesen)
    canvasManager.value.setBackgroundColorAudioReactive(cloneAudioReactiveConfig(bgAudioReactive))
  }

  function bumpBgAudioRevision() {
    bgAudioRevision.value++
  }

  // ── Handler für das Audio-Reaktiv-Panel (gleiche Semantik wie bei Bildern) ──
  function setBgAudioEnabled(enabled: unknown): void {
    bgAudioReactive.enabled = Boolean(enabled)
    if (!enabled) activeBgAudioPreset.value = null
    updateBgAudioReactive()
  }

  /** @param property - 'source'|'smoothing'|'easing'|'beatBoost'|'phase'|'gain' */
  function setBgAudioProperty(property: string, value: unknown): void {
    if (!(property in bgAudioReactive) || property === 'effects') return
    ;(bgAudioReactive as unknown as Record<string, unknown>)[property] = value
    updateBgAudioReactive()
  }

  function setBgEffectEnabled(effectName: string, enabled: unknown): void {
    const fx = bgAudioReactive.effects[effectName]
    if (!fx) return
    fx.enabled = Boolean(enabled)
    updateBgAudioReactive()
  }

  function setBgEffectIntensity(effectName: string, intensity: string | number): void {
    const fx = bgAudioReactive.effects[effectName]
    if (!fx) return
    const n = parseInt(intensity as string)
    if (!Number.isFinite(n)) return
    fx.intensity = Math.max(0, Math.min(100, n))
    updateBgAudioReactive()
  }

  function setBgEffectSource(effectName: string, source: string | null | undefined): void {
    const fx = bgAudioReactive.effects[effectName]
    if (!fx) return
    fx.source = source ? source : null
    updateBgAudioReactive()
  }

  function toggleBgAudioPreset(presetName: string): void {
    if (activeBgAudioPreset.value === presetName) {
      clearBgAudioPreset()
      return
    }
    if (activeBgAudioPreset.value === null) {
      bgUserEffectsBackup = cloneAudioReactiveConfig(bgAudioReactive)
    }
    if (!applyAudioReactivePreset(bgAudioReactive, presetName)) return
    activeBgAudioPreset.value = presetName
    updateBgAudioReactive()
    bumpBgAudioRevision()
  }

  function clearBgAudioPreset() {
    if (bgUserEffectsBackup) assignAudioReactiveConfig(bgAudioReactive, bgUserEffectsBackup)
    activeBgAudioPreset.value = null
    updateBgAudioReactive()
    bumpBgAudioRevision()
  }

  /** Speicherplatz wählen (0-basiert); ungültige Werte werden ignoriert. */
  function selectBgAudioSlot(index: number): void {
    if (!Number.isInteger(index) || index < 0 || index >= AUDIO_SLOT_COUNT) return
    if (index === bgAudioSlots.value.selected) return
    bgAudioSlots.value = { ...bgAudioSlots.value, selected: index }
    saveAudioSlots(bgAudioSlots.value, BACKGROUND_AUDIO_SLOT_KEYS)
  }

  /** Speichert die aktuellen Einstellungen im gewählten Speicherplatz. */
  function saveBgAudioSettings() {
    const slots = [...bgAudioSlots.value.slots]
    slots[bgAudioSlots.value.selected] = cloneAudioReactiveConfig(bgAudioReactive)
    bgAudioSlots.value = { ...bgAudioSlots.value, slots }
    saveAudioSlots(bgAudioSlots.value, BACKGROUND_AUDIO_SLOT_KEYS)
  }

  function applyBgAudioSettings() {
    if (!savedBgAudioSettings.value) return
    assignAudioReactiveConfig(bgAudioReactive, savedBgAudioSettings.value)
    activeBgAudioPreset.value = null
    updateBgAudioReactive()
    bumpBgAudioRevision()
  }

  /** Flache Snapshot-Felder (Preset/Beat-Marker) in die Konfiguration übernehmen. */
  function restoreBgAudioFromSnapshot(snapshot: BackgroundAudioSnapshot | null | undefined): void {
    applyBackgroundAudioSnapshot(bgAudioReactive, snapshot)
    activeBgAudioPreset.value = null
    bumpBgAudioRevision()
  }

  return {
    bgAudioReactive,
    activeBgAudioPreset,
    bgAudioRevision,
    hasSavedBgAudioSettings,
    selectedBgAudioSlot,
    filledBgAudioSlots,
    selectBgAudioSlot,
    updateBgAudioReactive,
    bumpBgAudioRevision,
    setBgAudioEnabled,
    setBgAudioProperty,
    setBgEffectEnabled,
    setBgEffectIntensity,
    setBgEffectSource,
    toggleBgAudioPreset,
    clearBgAudioPreset,
    saveBgAudioSettings,
    applyBgAudioSettings,
    restoreBgAudioFromSnapshot,
  }
}
