<template>
  <div class="audio-reactive-section">
    <AudioReactiveMaster />
    <AudioReactivePresets v-if="isEnabled" />
    <AudioReactiveEffects v-if="isEnabled" />
    <AudioReactiveActions v-if="isEnabled" />
  </div>
</template>

<script setup lang="ts">
import { ref, reactive, computed, toRef, provide } from 'vue'
import { EFFECT_NAMES } from '../../lib/audio/AudioReactiveEffects'
import {
  AUDIO_REACTIVE_PRESETS,
  AUDIO_REACTIVE_PRESET_LIST,
} from '../../lib/audio/audioReactiveConfig'
import { FILM_EFFECT_NAMES, migrateVintageFilm } from '../../lib/audio/vintageFilm'
import { useI18n } from '../../lib/i18n'
import AudioReactiveMaster from './audio-reactive/AudioReactiveMaster.vue'
import AudioReactivePresets from './audio-reactive/AudioReactivePresets.vue'
import AudioReactiveEffects from './audio-reactive/AudioReactiveEffects.vue'
import AudioReactiveActions from './audio-reactive/AudioReactiveActions.vue'
import type {
  AudioReactiveControls,
  AudioReactiveEffectItem,
  AudioReactiveEffectState,
  AudioReactiveExtraCategory,
  AudioReactiveMasterState,
} from './audio-reactive/audioReactiveControls'

const { t } = useI18n()

const props = withDefaults(
  defineProps<{
    hasActiveImage?: boolean
    hasSavedSettings?: boolean
    activeAudioPreset?: string | null
    /** Belegung der Speicherplätze für Speichern/Anwenden; null = keine Platzwahl */
    savedSlots?: readonly boolean[] | null
    /** Gewählter Speicherplatz, 0-basiert */
    selectedSlot?: number
    /** Überschrift der Presets; null = „Bild-Presets“ */
    presetsLabel?: string | null
    /** Zusätzliche Effekt-Kategorien (z. B. Gradient-Effekte des Hintergrunds) */
    extraCategories?: AudioReactiveExtraCategory[]
    /**
     * Nur diese Effekt-IDs anzeigen (null = alle). Kategorien ohne sichtbare
     * Effekte und Presets, deren Effekte alle ausgeblendet sind, entfallen.
     */
    allowedEffects?: readonly string[] | null
  }>(),
  {
    hasActiveImage: false,
    hasSavedSettings: false,
    activeAudioPreset: null,
    savedSlots: null,
    selectedSlot: 0,
    presetsLabel: null,
    extraCategories: () => [],
    allowedEffects: null,
  },
)

/** Pseudo-Events im Format nativer Input-Events (siehe asEvent) */
export interface AudioReactiveToggleEvent {
  target: { checked: boolean }
}
export interface AudioReactiveValueEvent {
  target: { value: string }
}

const emit = defineEmits<{
  'audio-reactive-toggle': [event: AudioReactiveToggleEvent]
  'source-change': [event: AudioReactiveValueEvent]
  'smoothing-change': [event: AudioReactiveValueEvent]
  'easing-change': [event: AudioReactiveValueEvent]
  'beat-boost-change': [event: AudioReactiveValueEvent]
  'phase-change': [event: AudioReactiveValueEvent]
  'gain-change': [event: AudioReactiveValueEvent]
  'toggle-preset': [presetId: string]
  'clear-preset': []
  'effect-toggle': [effectId: string, enabled: boolean]
  'effect-intensity-change': [effectId: string, intensity: string]
  'effect-source-change': [effectId: string, source: string]
  'save-settings': []
  'apply-settings': []
  'select-slot': [index: number]
}>()

// Einziger DOM-Zugriff: der Pegelbalken, den die Verwender pro Frame setzen.
const audioLevelBarRef = ref<HTMLElement | null>(null)

const isEnabled = ref(false)

const MASTER_DEFAULTS: AudioReactiveMasterState = {
  source: 'bass',
  smoothing: 50,
  gain: 1,
  easing: 'linear',
  beatBoost: 1,
  phase: 0,
}
/** Event je Master-Einstellung (Verwender hängen an diesen Namen). */
const MASTER_EVENTS = {
  source: 'source-change',
  smoothing: 'smoothing-change',
  gain: 'gain-change',
  easing: 'easing-change',
  beatBoost: 'beat-boost-change',
  phase: 'phase-change',
} as const
type MasterEventName = (typeof MASTER_EVENTS)[keyof typeof MASTER_EVENTS]
const master = reactive<AudioReactiveMasterState>({ ...MASTER_DEFAULTS })

/** Zustand je Effekt-ID; fehlt ein Eintrag, gilt der Kategorie-Standard. */
const effectStates = reactive<Record<string, AudioReactiveEffectState>>({})
function effectState(id: string, defaultIntensity = 80): AudioReactiveEffectState {
  return effectStates[id] ?? { enabled: false, intensity: defaultIntensity, source: '' }
}
function patchEffect(
  id: string,
  defaultIntensity: number,
  patch: Partial<AudioReactiveEffectState>,
) {
  effectStates[id] = { ...effectState(id, defaultIntensity), ...patch }
}

/**
 * Die Verwender lesen `event.target.value` bzw. `event.target.checked`
 * (früher echte DOM-Events). Dieses Format bleibt erhalten; Werte als String
 * wie vom nativen Input.
 */
const asEvent = <T,>(target: T) => ({ target })

function isAllowed(id: string) {
  return props.allowedEffects === null || props.allowedEffects.includes(id)
}
const filterAllowed = (list: AudioReactiveEffectItem[]) => list.filter((e) => isAllowed(e.id))

// Preset-Liste (gemeinsam mit Hintergrund-/Kachel-Panel); Presets, deren
// Effekte hier alle ausgeblendet sind, werden nicht angeboten.
const presetList = computed(() =>
  AUDIO_REACTIVE_PRESET_LIST.filter((p) =>
    Object.keys(AUDIO_REACTIVE_PRESETS[p.id]?.effects || {}).some(isAllowed),
  ),
)

// Effekt-Kategorien (mit i18n)
const colorEffects = computed(() =>
  filterAllowed([
    { id: 'hue', name: t('foto.effectNames.hue') },
    { id: 'brightness', name: t('foto.effectNames.brightness') },
    { id: 'saturation', name: t('foto.effectNames.saturation') },
    { id: 'contrast', name: t('foto.effectNames.contrast') },
    { id: 'grayscale', name: t('foto.effectNames.grayscale') },
    { id: 'sepia', name: t('foto.effectNames.sepia') },
    { id: 'invert', name: t('foto.effectNames.invert') },
  ]),
)

const transformEffects = computed(() =>
  filterAllowed([
    { id: 'scale', name: t('foto.effectNames.scale') },
    { id: 'rotation', name: t('foto.effectNames.rotation') },
    { id: 'skew', name: t('foto.effectNames.skew') },
    { id: 'perspective', name: t('foto.effectNames.perspective') },
    { id: 'freqSplit', name: t('foto.effectNames.freqSplit') },
  ]),
)

const movementEffects = computed(() =>
  filterAllowed([
    { id: 'shake', name: t('foto.effectNames.shake') },
    { id: 'bounce', name: t('foto.effectNames.bounce') },
    { id: 'swing', name: t('foto.effectNames.swing') },
    { id: 'orbit', name: t('foto.effectNames.orbit') },
    { id: 'figure8', name: t('foto.effectNames.figure8') },
    { id: 'wave', name: t('foto.effectNames.wave') },
    { id: 'spiral', name: t('foto.effectNames.spiral') },
    { id: 'float', name: t('foto.effectNames.float') },
  ]),
)

const specialEffects = computed(() =>
  filterAllowed([
    { id: 'glow', name: t('foto.effectNames.glow') },
    { id: 'border', name: t('foto.effectNames.border') },
    { id: 'blur', name: t('foto.effectNames.blur') },
    { id: 'strobe', name: t('foto.effectNames.strobe') },
    { id: 'chromatic', name: t('foto.effectNames.chromatic') },
    { id: 'vignettePulse', name: t('foto.effectNames.vignettePulse') },
  ]),
)

// Analogfilm (Vintage): sieben Effekte, einzeln schaltbar, je eigene Quelle und Intensität
const filmEffects = computed(() =>
  filterAllowed(FILM_EFFECT_NAMES.map((id) => ({ id, name: t(`foto.effectNames.${id}`) }))),
)

const rhythmEffects = computed(() =>
  filterAllowed([
    { id: 'beatPulse', name: t('foto.effectNames.beatPulse') },
    { id: 'zoomPunch', name: t('foto.effectNames.zoomPunch') },
    { id: 'bpmPulse', name: t('foto.effectNames.bpmPulse') },
    { id: 'beatFlip', name: t('foto.effectNames.beatFlip') },
    { id: 'colorStrobe', name: t('foto.effectNames.colorStrobe') },
    { id: 'impulseShake', name: t('foto.effectNames.impulseShake') },
  ]),
)

// Handlers
function setEnabled(enabled: boolean) {
  isEnabled.value = enabled
  emit('audio-reactive-toggle', asEvent({ checked: enabled }))
}

function setMaster<K extends keyof AudioReactiveMasterState>(
  prop: K,
  value: AudioReactiveMasterState[K],
) {
  master[prop] = value
  // Alle Master-Events tragen dasselbe Payload; die Union der Namen kennt die Overload-Signatur nicht
  const emitMaster = emit as (name: MasterEventName, event: AudioReactiveValueEvent) => void
  emitMaster(MASTER_EVENTS[prop], asEvent({ value: String(value) }))
}

function effectToggle(id: string, enabled: boolean, defaultIntensity: number) {
  patchEffect(id, defaultIntensity, { enabled })
  emit('effect-toggle', id, enabled)
}
function effectSourceChange(id: string, source: string, defaultIntensity: number) {
  patchEffect(id, defaultIntensity, { source })
  emit('effect-source-change', id, source)
}
function effectIntensityChange(id: string, intensity: number, defaultIntensity: number) {
  patchEffect(id, defaultIntensity, { intensity })
  emit('effect-intensity-change', id, String(intensity))
}

/** Gelesene Teile einer Audio-Reaktiv-Konfiguration (alle optional) */
type LoadedAudioReactive = Partial<Omit<AudioReactiveMasterState, 'source' | 'easing'>> & {
  enabled?: boolean
  source?: string
  easing?: string
  effects?: Record<string, Partial<{ enabled: boolean; intensity: number; source: string | null }>>
}
/** Bild, Objekt mit `audioReactive` oder direkt eine Konfiguration */
type AudioReactiveSettingsSource = LoadedAudioReactive & {
  fotoSettings?: { audioReactive?: LoadedAudioReactive | null } | null
  audioReactive?: LoadedAudioReactive | null
}

/**
 * Lädt Audio-Reaktiv Einstellungen in die UI.
 *
 * Akzeptiert ein Bild (`{ fotoSettings: { audioReactive } }`), ein Objekt mit
 * `audioReactive` oder direkt eine Konfiguration (`{ enabled, effects, … }`).
 */
function loadSettings(imageData: AudioReactiveSettingsSource | null | undefined) {
  if (!imageData) {
    isEnabled.value = false
    Object.assign(master, MASTER_DEFAULTS)
    for (const id of Object.keys(effectStates)) delete effectStates[id]
    return
  }

  const audioReactive =
    imageData.fotoSettings?.audioReactive ||
    imageData.audioReactive ||
    (imageData.effects ? (imageData as LoadedAudioReactive) : ({} as LoadedAudioReactive))

  isEnabled.value = audioReactive.enabled || false
  Object.assign(master, {
    source: audioReactive.source || 'bass',
    smoothing: audioReactive.smoothing ?? 50,
    gain: audioReactive.gain ?? 1,
    easing: audioReactive.easing || 'linear',
    beatBoost: audioReactive.beatBoost ?? 1,
    phase: audioReactive.phase ?? 0,
  })

  // Alle Effekte setzen – inkl. Rhythmus-Effekte und zusätzlicher Kategorien
  // (z. B. Gradient-Effekte des Hintergrunds)
  const effects = audioReactive.effects || {}
  // früherer Sammel-Effekt „Analogfilm“ → Einzel-Effekte (vor der Anzeige)
  migrateVintageFilm(effects)
  const allEffectIds = [
    ...EFFECT_NAMES,
    ...props.extraCategories.flatMap((cat) => (cat.effects || []).map((e) => e.id)),
  ]
  for (const id of allEffectIds) {
    const fx = effects[id]
    effectStates[id] = {
      enabled: fx?.enabled || false,
      intensity: fx?.intensity ?? 80,
      source: fx?.source || '',
    }
  }

  console.log('🔊 Audio-Reaktiv Einstellungen geladen:', audioReactive)
}

// The sub-sections consume state, refs and handlers through provide/inject.
const controls: AudioReactiveControls = {
  hasActiveImage: toRef(props, 'hasActiveImage'),
  hasSavedSettings: toRef(props, 'hasSavedSettings'),
  savedSlots: toRef(props, 'savedSlots'),
  selectedSlot: toRef(props, 'selectedSlot'),
  presetsLabel: computed(() => props.presetsLabel ?? t('foto.presets')),
  activeAudioPreset: toRef(props, 'activeAudioPreset'),
  isEnabled,
  master,
  audioLevelBarRef,
  presetList,
  colorEffects,
  transformEffects,
  movementEffects,
  specialEffects,
  rhythmEffects,
  filmEffects,
  extraCategories: toRef(props, 'extraCategories'),
  setEnabled,
  setMaster,
  effectState,
  togglePreset: (id) => emit('toggle-preset', id),
  clearPreset: () => emit('clear-preset'),
  effectToggle,
  effectSourceChange,
  effectIntensityChange,
  saveSettings: () => emit('save-settings'),
  applySettings: () => emit('apply-settings'),
  selectSlot: (index) => emit('select-slot', index),
}
provide('audioReactiveControls', controls)

// Öffentliche API: loadSettings (alle Verwender), audioLevelBarRef
// (Pegelanzeige), isEnabled.
defineExpose({
  audioLevelBarRef,
  isEnabled,
  loadSettings,
})
</script>

<style scoped>
.audio-reactive-section {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
</style>
