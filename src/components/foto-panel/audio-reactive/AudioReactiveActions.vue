<template>
  <div v-if="savedSlots" class="audio-slot-row" role="group" :aria-label="t('foto.audioSlot')">
    <span class="slot-label">{{ t('foto.audioSlot') }}</span>
    <button
      v-for="(filled, index) in savedSlots"
      :key="index"
      type="button"
      class="slot-btn"
      :class="{ active: index === selectedSlot, filled }"
      :aria-pressed="index === selectedSlot"
      :title="slotTitle(index, filled)"
      @click="selectSlot(index)"
    >
      {{ index + 1 }}
    </button>
  </div>
  <div class="audio-preset-actions" :class="{ 'with-slots': !!savedSlots }">
    <button class="btn-preset-action btn-save" :disabled="!hasActiveImage" @click="saveSettings">
      {{ t('foto.save') }}
    </button>
    <button
      class="btn-preset-action btn-apply"
      :disabled="!hasSavedSettings"
      @click="applySettings"
    >
      {{ t('foto.apply') }}
    </button>
  </div>
</template>

<script setup lang="ts">
import { inject } from 'vue'
import { useI18n } from '../../../lib/i18n'
import type { AudioReactiveControls } from './audioReactiveControls'

const { t } = useI18n()
const arc = inject('audioReactiveControls') as AudioReactiveControls

const slotTitle = (index: number, filled: boolean) =>
  t(filled ? 'foto.audioSlotFilled' : 'foto.audioSlotEmpty').replace('{n}', String(index + 1))
const {
  hasActiveImage,
  hasSavedSettings,
  savedSlots,
  selectedSlot,
  saveSettings,
  applySettings,
  selectSlot,
} = arc
</script>

<style scoped>
.audio-slot-row {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid color-mix(in srgb, var(--ds-link) 10%, transparent);
}
.slot-label {
  flex: 1;
  font-size: var(--ds-text-xs);
  color: var(--text-muted);
}
.slot-btn {
  min-width: 26px;
  padding: 4px 0;
  font-size: var(--ds-text-xs);
  border: 1px solid var(--border-color);
  border-radius: var(--ds-radius-sm);
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
  transition: all var(--ds-duration) var(--ds-ease);
}
.slot-btn.filled {
  color: var(--text-primary);
  background: color-mix(in srgb, var(--ds-link) 12%, transparent);
}
.slot-btn.active {
  border-color: var(--ds-link);
  color: var(--ds-link);
}
.slot-btn:focus-visible {
  outline: 2px solid var(--ds-link);
  outline-offset: 2px;
}
.audio-preset-actions.with-slots {
  margin-top: 6px;
  padding-top: 0;
  border-top: none;
}
.audio-preset-actions {
  display: flex;
  gap: 6px;
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid color-mix(in srgb, var(--ds-link) 10%, transparent);
}
.btn-preset-action {
  flex: 1;
  padding: 5px 8px;
  font-size: var(--ds-text-xs);
  font-weight: var(--ds-weight-medium);
  border: none;
  border-radius: var(--ds-radius-sm);
  cursor: pointer;
  transition: all var(--ds-duration) var(--ds-ease);
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
}
.btn-preset-action:disabled {
  opacity: 0.3;
  cursor: not-allowed;
}
.btn-save {
  background: color-mix(in srgb, var(--ds-link) 15%, transparent);
  color: var(--ds-link);
}
.btn-save:not(:disabled):hover {
  background: color-mix(in srgb, var(--ds-link) 25%, transparent);
}
.btn-apply {
  background: color-mix(in srgb, var(--ds-danger) 15%, transparent);
  color: var(--ds-link);
}
.btn-apply:not(:disabled):hover {
  background: color-mix(in srgb, var(--ds-danger) 25%, transparent);
}

[data-theme='light'] .btn-save {
  background: var(--ds-surface-2);
  color: var(--text-primary);
}
[data-theme='light'] .btn-save:not(:disabled):hover {
  background: var(--btn-hover);
}
[data-theme='light'] .btn-apply {
  background: var(--ds-surface-2);
  color: var(--text-primary);
}
[data-theme='light'] .btn-apply:not(:disabled):hover {
  background: var(--btn-hover);
}
</style>
