import { computed, reactive, ref, watch } from 'vue'
import { historyApplyRevision } from '../lib/history/historyRecorder'
import { useI18n } from '../lib/i18n'
import {
  AUDIO_REACTIVE_PRESETS,
  TEXT_REACTION_DEFAULTS,
  TEXT_REACTION_PRESETS,
  applyAudioReactivePreset,
  assignAudioReactiveConfig,
  cloneAudioReactiveConfig,
  ensureTextAudioReactive,
  type TextAudioReactiveConfig,
} from '../lib/audio/audioReactiveConfig'
import {
  AUDIO_SLOT_COUNT,
  TEXT_AUDIO_SLOT_KEYS,
  loadAudioSlots,
  saveAudioSlots,
} from '../lib/audioReactiveSlots'
import type { useToastStore } from '../stores/toastStore'
import type { TextObject } from '../lib/textManager/types'
import type { CanvasManagerRef, SelectedTextRef } from './types'

type ToastStore = ReturnType<typeof useToastStore>

// Aktives Effekt-Preset und Backup der Nutzer-Effekte pro Text-ID (modulweit,
// damit ein Wechsel des markierten Textes den Zustand nicht verliert).
const activePresetsByText = reactive<Record<TextObject['id'], string | null>>({})
const userEffectsBackups = new Map<TextObject['id'], TextAudioReactiveConfig>()

// Speicherplätze für „Speichern“/„Anwenden“ (lib/audioReactiveSlots), getrennt
// von denen der Bilder. Der frühere einzelne Speicherstand landet in Platz 1.
const loadTextSlots = () => loadAudioSlots<TextAudioReactiveConfig>(TEXT_AUDIO_SLOT_KEYS)
const audioSlots = ref(loadTextSlots())
const savedPreset = computed(() => audioSlots.value.slots[audioSlots.value.selected] ?? null)

/**
 * Audio-Reaktiv-Logik für Texte. Die Konfiguration hat dieselbe Struktur wie
 * bei Bildern (Master inkl. Easing/Beat-Boost/Phase/Gain, Effekte mit eigener
 * Quelle) plus Text-Extras: Threshold/Attack/Release und Blinken (minimum/ease).
 *
 * @param selectedText - markiertes Text-Objekt
 */
export function useAudioReactiveText(
  selectedText: SelectedTextRef,
  canvasManager: CanvasManagerRef,
  toastStore?: ToastStore | null,
) {
  const { t } = useI18n()
  const hasAudioEffectsPreset = computed(() => savedPreset.value !== null)
  const selectedAudioSlot = computed(() => audioSlots.value.selected)
  const filledAudioSlots = computed(() => audioSlots.value.slots.map((cfg) => cfg !== null))
  // Zähler für externe Änderungen (Preset/Laden/Reset), damit das Panel neu einliest
  const revision = ref(0)
  // Undo/Redo gilt als externe Änderung → Panel neu einlesen
  watch(historyApplyRevision, () => revision.value++)

  function updateText() {
    if (canvasManager.value && canvasManager.value.redrawCallback) {
      canvasManager.value.redrawCallback()
    }
  }

  /** Stellt die vollständige Konfiguration des markierten Textes sicher. */
  function ar() {
    const text = selectedText.value
    if (!text) return null
    text.audioReactive = ensureTextAudioReactive(text.audioReactive)
    return text.audioReactive
  }

  const activeEffectPreset = computed(() => {
    const id = selectedText.value?.id
    return id === undefined ? null : (activePresetsByText[id] ?? null)
  })

  // ── Master ────────────────────────────────────────────────────────────────
  function toggleAudioReactive() {
    const cfg = ar()
    if (!cfg) return
    setAudioEnabled(!cfg.enabled)
  }

  function setAudioEnabled(enabled: unknown) {
    const cfg = ar()
    if (!cfg) return
    cfg.enabled = Boolean(enabled)
    if (!enabled && selectedText.value?.id !== undefined) {
      activePresetsByText[selectedText.value.id] = null
    }
    updateText()
  }

  /** @param property - 'source'|'smoothing'|'easing'|'beatBoost'|'phase'|'gain'|'threshold'|'attack'|'release' */
  function setAudioProperty(property: string, value: unknown) {
    const cfg = ar()
    if (!cfg || property === 'effects' || !(property in cfg)) return
    ;(cfg as unknown as Record<string, unknown>)[property] = value
    updateText()
  }

  // ── Effekte ───────────────────────────────────────────────────────────────
  function setEffectEnabled(effectName: string, enabled: unknown) {
    const fx = ar()?.effects?.[effectName]
    if (!fx) return
    fx.enabled = Boolean(enabled)
    updateText()
  }

  function setEffectIntensity(effectName: string, intensity: string | number) {
    const fx = ar()?.effects?.[effectName]
    if (!fx) return
    const n = parseInt(String(intensity))
    if (!Number.isFinite(n)) return
    fx.intensity = Math.max(0, Math.min(100, n))
    updateText()
  }

  function setEffectSource(effectName: string, source: string | null | undefined) {
    const fx = ar()?.effects?.[effectName]
    if (!fx) return
    fx.source = source ? source : null
    updateText()
  }

  // ── Effekt-Presets (gemeinsam mit Bildern/Hintergrund/Kacheln) ────────────
  function toggleEffectPreset(presetName: string) {
    const cfg = ar()
    const id = selectedText.value?.id
    if (!cfg || id === undefined) return
    if (activePresetsByText[id] === presetName) {
      clearEffectPreset()
      return
    }
    if (!activePresetsByText[id]) {
      userEffectsBackups.set(id, cloneAudioReactiveConfig(cfg))
    }
    if (!applyAudioReactivePreset(cfg, presetName)) return
    activePresetsByText[id] = presetName
    revision.value++
    updateText()
  }

  function clearEffectPreset() {
    const cfg = ar()
    const id = selectedText.value?.id
    if (!cfg || id === undefined) return
    const backup = userEffectsBackups.get(id)
    if (backup) assignAudioReactiveConfig(cfg, backup)
    activePresetsByText[id] = null
    revision.value++
    updateText()
  }

  // ── Text-spezifische Reaktions-Presets (Threshold/Attack/Release …) ───────
  function applyAudioPreset(presetName: string) {
    const cfg = ar()
    const preset = TEXT_REACTION_PRESETS[presetName]
    if (!cfg || !preset) return
    Object.assign(cfg, preset)
    revision.value++
    updateText()
    console.log(`🎛️ Audio-Preset "${presetName}" angewendet`)
  }

  function resetAudioSettings() {
    const cfg = ar()
    if (!cfg) return
    Object.assign(cfg, TEXT_REACTION_DEFAULTS, { smoothing: 50, beatBoost: 1.0 })
    if (cfg.effects?.opacity) {
      cfg.effects.opacity.minimum = 0
      cfg.effects.opacity.ease = false
    }
    revision.value++
    updateText()
  }

  function resetAllAudioEffects() {
    const cfg = ar()
    if (!cfg?.effects) return
    for (const fx of Object.values(cfg.effects)) {
      fx.enabled = false
      fx.intensity = 50
      if ('minimum' in fx) fx.minimum = 0
      if ('ease' in fx) fx.ease = false
    }
    if (selectedText.value?.id !== undefined) activePresetsByText[selectedText.value.id] = null
    revision.value++
    updateText()
  }

  // ── Speichern / Laden (localStorage) ──────────────────────────────────────
  function checkAudioEffectsPreset() {
    audioSlots.value = loadTextSlots()
  }

  /** Speicherplatz wählen (0-basiert); ungültige Werte werden ignoriert. */
  function selectAudioSlot(index: number) {
    if (!Number.isInteger(index) || index < 0 || index >= AUDIO_SLOT_COUNT) return
    if (index === audioSlots.value.selected) return
    audioSlots.value = { ...audioSlots.value, selected: index }
    saveAudioSlots(audioSlots.value, TEXT_AUDIO_SLOT_KEYS)
  }

  function saveAudioEffectsPreset() {
    const cfg = ar()
    if (!cfg) {
      toastStore?.warning?.(t('textManager.noEffectsToSave'))
      return
    }
    const slots = [...audioSlots.value.slots]
    slots[audioSlots.value.selected] = cloneAudioReactiveConfig(cfg)
    audioSlots.value = { ...audioSlots.value, slots }
    if (saveAudioSlots(audioSlots.value, TEXT_AUDIO_SLOT_KEYS)) {
      toastStore?.success?.(t('textManager.effectsPresetSaved'))
    } else {
      toastStore?.error?.(t('textManager.effectsPresetSaveError'))
    }
  }

  function loadAudioEffectsPreset() {
    const cfg = ar()
    if (!cfg) {
      toastStore?.warning?.(t('textManager.selectTextFirst'))
      return
    }
    const preset = savedPreset.value
    if (!preset) {
      toastStore?.warning?.(t('textManager.noPresetSaved'))
      return
    }
    // Gemeinsame Felder + Effekte übernehmen, danach Text-Extras
    assignAudioReactiveConfig(cfg, { ...preset, enabled: true })
    for (const key of ['threshold', 'attack', 'release'] as const) {
      if (preset[key] !== undefined) cfg[key] = preset[key]
    }
    if (preset.effects?.opacity && cfg.effects.opacity) {
      if (preset.effects.opacity.minimum !== undefined)
        cfg.effects.opacity.minimum = preset.effects.opacity.minimum
      if (preset.effects.opacity.ease !== undefined)
        cfg.effects.opacity.ease = preset.effects.opacity.ease
    }
    if (selectedText.value?.id !== undefined) activePresetsByText[selectedText.value.id] = null
    revision.value++
    updateText()
    toastStore?.success?.(t('textManager.effectsPresetLoaded'))
  }

  return {
    hasAudioEffectsPreset,
    selectedAudioSlot,
    filledAudioSlots,
    selectAudioSlot,
    revision,
    activeEffectPreset,
    effectPresetDefinitions: AUDIO_REACTIVE_PRESETS,
    ensureConfig: ar,
    toggleAudioReactive,
    setAudioEnabled,
    setAudioProperty,
    setEffectEnabled,
    setEffectIntensity,
    setEffectSource,
    toggleEffectPreset,
    clearEffectPreset,
    applyAudioPreset,
    resetAudioSettings,
    resetAllAudioEffects,
    checkAudioEffectsPreset,
    saveAudioEffectsPreset,
    loadAudioEffectsPreset,
  }
}
