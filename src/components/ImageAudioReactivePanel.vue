<template>
  <p v-if="!currentActiveImage" class="no-image-hint" role="status">
    {{ t('foto.selectImageHint') }}
  </p>
  <AudioReactivePanel
    ref="audioReactivePanelRef"
    :has-active-image="!!currentActiveImage"
    :has-saved-settings="hasSavedAudioSettings"
    :active-audio-preset="activeAudioPreset"
    :saved-slots="filledAudioSlots"
    :selected-slot="selectedAudioSlot"
    @audio-reactive-toggle="onToggle"
    @source-change="onAudioReactiveSourceChange"
    @smoothing-change="onAudioReactiveSmoothingChange"
    @easing-change="onAudioReactiveEasingChange"
    @beat-boost-change="onAudioReactiveBeatBoostChange"
    @phase-change="onAudioReactivePhaseChange"
    @gain-change="onAudioReactiveGainChange"
    @toggle-preset="onTogglePreset"
    @clear-preset="onClearPreset"
    @effect-toggle="onEffectToggle"
    @effect-intensity-change="onEffectIntensityChange"
    @effect-source-change="onEffectSourceChange"
    @save-settings="saveAudioReactiveSettings"
    @apply-settings="onApplySettings"
    @select-slot="selectAudioSlot"
  />
</template>

<script setup lang="ts">
import { ref, inject, watch, onMounted, nextTick, type Ref } from 'vue'
import AudioReactivePanel, {
  type AudioReactiveToggleEvent,
} from './foto-panel/AudioReactivePanel.vue'
import { useImageAudioReactive } from '../composables/useImageAudioReactive'
import { historyApplyRevision } from '../lib/history/historyRecorder'
import { useI18n } from '../lib/i18n'
import { useToastStore } from '../stores/toastStore'
import type { FotoManager } from '../lib/fotoManager'

const { t } = useI18n()
const toastStore = useToastStore()

const fotoManagerRef = inject('fotoManager') as Ref<FotoManager | null | undefined> | undefined

const audioReactivePanelRef = ref<InstanceType<typeof AudioReactivePanel> | null>(null)

const {
  currentActiveImage,
  activeAudioPreset,
  hasSavedAudioSettings,
  selectedAudioSlot,
  filledAudioSlots,
  selectAudioSlot,
  onAudioReactiveToggle,
  onAudioReactiveSourceChange,
  onAudioReactiveSmoothingChange,
  onAudioReactiveEasingChange,
  onAudioReactiveBeatBoostChange,
  onAudioReactivePhaseChange,
  onAudioReactiveGainChange,
  toggleAudioPreset,
  clearAudioPreset,
  onEffectToggle,
  onEffectIntensityChange,
  onEffectSourceChange,
  saveAudioReactiveSettings,
  applyAudioReactiveSettings,
} = useImageAudioReactive(fotoManagerRef)

/** Anzeige des Panels mit den Einstellungen des aktiven Bildes abgleichen. */
function reloadPanel() {
  audioReactivePanelRef.value?.loadSettings(currentActiveImage.value)
}

// Ohne ausgewähltes Bild wirkt der Schalter auf nichts: Hinweis zeigen und
// den Schalter wieder ausschalten.
function onToggle(event: AudioReactiveToggleEvent) {
  if (!currentActiveImage.value) {
    if (event.target.checked) toastStore.warning(t('foto.selectImageFirst'))
    reloadPanel()
    return
  }
  onAudioReactiveToggle(event)
}

// Presets und „Anwenden“ ändern Schalter, Regler und Effekte des Bildes:
// danach die Anzeige neu einlesen.
function onTogglePreset(presetId: string) {
  toggleAudioPreset(presetId)
  reloadPanel()
}
function onClearPreset() {
  clearAudioPreset()
  reloadPanel()
}
function onApplySettings() {
  applyAudioReactiveSettings()
  reloadPanel()
}

// Reflect the currently selected image's settings in the panel UI.
watch(
  currentActiveImage,
  (newImage) => {
    audioReactivePanelRef.value?.loadSettings(newImage)
  },
  { immediate: false },
)

// Nach Undo/Redo: Einstellungen des aktiven Bildes neu einlesen
watch(historyApplyRevision, async () => {
  await nextTick()
  reloadPanel()
})

onMounted(async () => {
  // The panel mounts lazily (when the popover opens): sync it with whatever
  // image is currently active.
  await nextTick()
  reloadPanel()
})
</script>

<style scoped>
.no-image-hint {
  margin: 0 0 8px;
  font-size: var(--ds-text-xs);
  color: var(--text-muted);
}
</style>
