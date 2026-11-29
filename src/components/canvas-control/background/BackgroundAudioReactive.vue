<template>
  <div class="audio-reactive-section">
    <h5>{{ t('canvasControl.audioReactive') }}</h5>

    <!-- Bild oder Video verdeckt die Farbe: Einstellungen wirken, sind aber nicht zu sehen -->
    <p v-if="hasImageBackground || hasVideoBackground" class="bg-covered-hint" role="status">
      {{ t('canvasControl.audioReactiveCoveredHint') }}
    </p>

    <!--
      Identisches Panel wie bei Bild-Audio-Reaktiv (Master, Presets, alle Effekt-
      Kategorien, Speichern/Anwenden) – plus Gradient-Effekte als eigene Kategorie.
    -->
    <AudioReactivePanel
      ref="panelRef"
      :has-active-image="true"
      :has-saved-settings="hasSavedBgAudioSettings"
      :active-audio-preset="activeBgAudioPreset"
      :saved-slots="filledBgAudioSlots"
      :selected-slot="selectedBgAudioSlot"
      :presets-label="t('canvasControl.audioPresets')"
      :extra-categories="extraCategories"
      @audio-reactive-toggle="(e) => setBgAudioEnabled(e.target.checked)"
      @source-change="(e) => setBgAudioProperty('source', e.target.value)"
      @smoothing-change="(e) => setBgAudioProperty('smoothing', parseInt(e.target.value))"
      @easing-change="(e) => setBgAudioProperty('easing', e.target.value)"
      @beat-boost-change="(e) => setBgAudioProperty('beatBoost', parseFloat(e.target.value))"
      @phase-change="(e) => setBgAudioProperty('phase', parseInt(e.target.value))"
      @gain-change="(e) => setBgAudioProperty('gain', parseFloat(e.target.value))"
      @toggle-preset="toggleBgAudioPreset"
      @clear-preset="clearBgAudioPreset"
      @effect-toggle="setBgEffectEnabled"
      @effect-intensity-change="setBgEffectIntensity"
      @effect-source-change="setBgEffectSource"
      @save-settings="saveBgAudioSettings"
      @apply-settings="applyBgAudioSettings"
      @select-slot="selectBgAudioSlot"
    />
  </div>
</template>

<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { BgSettingsApi } from '../../../composables/useBgSettings'
import { useI18n } from '../../../lib/i18n'
import AudioReactivePanel from '../../foto-panel/AudioReactivePanel.vue'
import { getAudioAnalysisData, type AudioAnalysisData } from '../../../lib/audio/audioAnalysisData'
import type { AudioReactivePanelApi } from '../../../composables/audioReactive/useAudioReactiveTarget'

const { t } = useI18n()
const bg = inject('bgSettings') as BgSettingsApi
const {
  gradientEnabled,
  gradientType,
  hasImageBackground,
  hasVideoBackground,
  bgAudioReactive,
  activeBgAudioPreset,
  bgAudioRevision,
  hasSavedBgAudioSettings,
  selectedBgAudioSlot,
  filledBgAudioSlots,
  selectBgAudioSlot,
  setBgAudioEnabled,
  setBgAudioProperty,
  setBgEffectEnabled,
  setBgEffectIntensity,
  setBgEffectSource,
  toggleBgAudioPreset,
  clearBgAudioPreset,
  saveBgAudioSettings,
  applyBgAudioSettings,
} = bg

const panelRef = ref<AudioReactivePanelApi | null>(null)

// Gradient-Effekte nur anbieten, wenn der Gradient aktiv ist – und nur den
// Effekt, der beim gewählten Typ wirkt: Puls verändert die Ausdehnung des
// radialen, Rotation den Winkel des linearen Verlaufs (BackgroundRenderer).
const extraCategories = computed(() =>
  gradientEnabled.value
    ? [
        {
          title: t('canvasControl.gradientEffects'),
          effects: [
            gradientType.value === 'radial'
              ? { id: 'gradientPulse', name: t('canvasControl.gradientPulse') }
              : { id: 'gradientRotation', name: t('canvasControl.gradientRotation') },
          ],
          defaultIntensity: 80,
        },
      ]
    : [],
)

function syncPanel() {
  panelRef.value?.loadSettings(bgAudioReactive)
}

// Bei externen Änderungen (Preset, Snapshot, Anwenden, Gradient an/aus) die
// unkontrollierten Panel-Controls neu einlesen.
watch([bgAudioRevision, extraCategories], async () => {
  await nextTick()
  syncPanel()
})

// ── Audio-Pegel-Anzeige (wie beim Bild-Panel, aber für die Hintergrund-Quelle) ──
let levelAnimationId: number | null = null

function levelFor(audioData: AudioAnalysisData, source: string | undefined) {
  switch (source) {
    case 'mid':
      return audioData.smoothMid ?? 0
    case 'treble':
      return audioData.smoothTreble ?? 0
    case 'volume':
      return audioData.smoothVolume ?? 0
    case 'bass':
    default:
      return audioData.smoothBass ?? 0
  }
}

function updateLevel() {
  levelAnimationId = null
  const bar = panelRef.value?.audioLevelBarRef
  if (!bar || !bgAudioReactive.enabled) return
  const audioData = getAudioAnalysisData()
  if (audioData) {
    const percent = Math.min(100, (levelFor(audioData, bgAudioReactive.source) / 255) * 100)
    bar.style.width = percent + '%'
    bar.style.background =
      percent > 70
        ? 'linear-gradient(90deg, #4ade80, #fbbf24, #ef4444)'
        : percent > 40
          ? 'linear-gradient(90deg, #4ade80, #fbbf24)'
          : '#4ade80'
  }
  levelAnimationId = requestAnimationFrame(updateLevel)
}

function startLevelIndicator() {
  if (levelAnimationId === null) levelAnimationId = requestAnimationFrame(updateLevel)
}

function stopLevelIndicator() {
  if (levelAnimationId !== null) cancelAnimationFrame(levelAnimationId)
  levelAnimationId = null
}

watch(
  () => bgAudioReactive.enabled,
  async (enabled) => {
    await nextTick()
    if (enabled) startLevelIndicator()
    else stopLevelIndicator()
  },
)

onMounted(async () => {
  await nextTick()
  syncPanel()
  if (bgAudioReactive.enabled) startLevelIndicator()
})

onBeforeUnmount(stopLevelIndicator)
</script>

<style scoped src="./background-shared.css"></style>
<style scoped>
.audio-reactive-section {
  margin-top: 10px;
  padding: 8px;
  background: var(--card-bg);
  border: 1px solid var(--border-color);
  border-left: 2px solid var(--ds-link);
  border-radius: var(--ds-radius-sm);
}
.audio-reactive-section h5 {
  margin: 0 0 8px 0;
  font-size: var(--ds-text-xs);
  font-weight: var(--ds-weight-semibold);
  color: var(--ds-link);
  text-transform: uppercase;
  letter-spacing: 0.3px;
}
.bg-covered-hint {
  margin: 0 0 8px;
  font-size: var(--ds-text-xs);
  color: var(--text-muted);
}
[data-theme='light'] .audio-reactive-section h5 {
  color: var(--accent-ink);
}
[data-theme='light'] .audio-reactive-section {
  border-left-color: var(--accent-primary);
}
</style>
