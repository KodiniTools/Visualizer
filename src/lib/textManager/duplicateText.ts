/**
 * Text duplizieren (Strg+D, Strg+C/V und Knopf „Text duplizieren“).
 *
 * Übernimmt Inhalt und alle Einstellungen (Schrift, Kontur, Schatten,
 * Rotation, Audio-Reaktiv, Animation) als unabhängige Kopie, leicht versetzt.
 * Neu sind nur ID und Laufzeit-Zustand (Animationsstand, „nicht auf Canvas“).
 *
 * @module textManager/duplicateText
 */
import type { TextObject } from './types'

type Loose = Record<string, unknown>

/** Versatz der Kopie (relativ zum Canvas) */
export const DUPLICATE_OFFSET = 0.05

/** Ausschnitt des CanvasManagers, den das Duplizieren braucht */
export interface DuplicateTextTarget {
  addText(text: unknown, options: Loose): unknown
  redrawCallback?: (() => void) | null
}

/**
 * Einstellungen eines Texts als tiefe Kopie, ohne ID/Typ/Laufzeit-Zustand,
 * Position um `offset` versetzt.
 */
export function textDuplicateProps(source: Loose, offset = DUPLICATE_OFFSET): Loose {
  const { id: _id, type: _type, offCanvas: _off, ...rest } = source
  const copy = JSON.parse(JSON.stringify(rest)) as Loose
  const animation = copy.animation as Loose | undefined
  if (animation && typeof animation === 'object') delete animation._state
  copy.relX = (Number(source.relX) || 0) + offset
  copy.relY = (Number(source.relY) || 0) + offset
  return copy
}

/**
 * Legt eine Kopie des Texts auf dem Canvas an und markiert sie.
 * @returns die Kopie oder null, wenn der CanvasManager keinen Text anlegt
 */
export function duplicateTextOnCanvas(
  target: DuplicateTextTarget,
  source: Loose,
  offset = DUPLICATE_OFFSET,
): TextObject | null {
  const props = textDuplicateProps(source, offset)
  // Ältere Kopien (Zwischenablage) können den Inhalt noch unter `text` führen
  const content = (source.content ?? source.text) as string | undefined
  const created = target.addText(content, { relX: props.relX, relY: props.relY })
  if (!created || typeof created !== 'object') return null
  Object.assign(created, props)
  target.redrawCallback?.()
  return created as TextObject
}
