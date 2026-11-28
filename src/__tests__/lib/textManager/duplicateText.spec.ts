import { describe, it, expect, vi } from 'vitest'
import { createTextObject } from '../../../lib/textManager/createTextObject'
import { duplicateTextOnCanvas, textDuplicateProps } from '../../../lib/textManager/duplicateText'
import type { TextObject } from '../../../lib/textManager/types'

/** Ziel wie der CanvasManager: addText legt über die echte Factory an */
function target() {
  const created: TextObject[] = []
  return {
    created,
    redrawCallback: vi.fn(),
    addText: vi.fn((content: string, options: Record<string, number>) => {
      const obj = createTextObject(content, options)
      created.push(obj)
      return obj
    }),
  }
}

function styledText(): TextObject {
  const t = createTextObject('Hallo Welt', { relX: 0.3, relY: 0.4, fontSize: 72 })
  t.fontFamily = 'Supreme'
  t.color = '#00ff00'
  t.letterSpacing = 6
  t.stroke = { enabled: true, color: '#111111', width: 4 }
  t.shadow = { color: '#222222', blur: 8, offsetX: 2, offsetY: 3 }
  t.rotation = 15
  t.audioReactive.enabled = false
  t.animation.type = 'fade'
  t.animation._state = { startTime: 123 } as TextObject['animation']['_state']
  t.offCanvas = true
  return t
}

describe('Text duplizieren', () => {
  it('übernimmt Inhalt und alle Einstellungen, versetzt um 5 %', () => {
    const tg = target()
    const src = styledText()
    const copy = duplicateTextOnCanvas(tg, src as unknown as Record<string, unknown>)!
    expect(copy).toBe(tg.created[0])
    expect(copy.content).toBe('Hallo Welt')
    expect(copy.id).not.toBe(src.id)
    expect(copy.relX).toBeCloseTo(0.35)
    expect(copy.relY).toBeCloseTo(0.45)
    expect(copy).toMatchObject({
      fontSize: 72,
      fontFamily: 'Supreme',
      color: '#00ff00',
      letterSpacing: 6,
      stroke: { enabled: true, color: '#111111', width: 4 },
      shadow: { color: '#222222', blur: 8, offsetX: 2, offsetY: 3 },
      rotation: 15,
    })
    expect(copy.audioReactive.enabled).toBe(false)
    expect(copy.animation.type).toBe('fade')
    expect(tg.redrawCallback).toHaveBeenCalledTimes(1)
  })

  it('Kopie ist unabhängig, ohne Laufzeit-Zustand und auf dem Canvas', () => {
    const tg = target()
    const src = styledText()
    const copy = duplicateTextOnCanvas(tg, src as unknown as Record<string, unknown>)!
    copy.stroke.width = 9
    copy.audioReactive.enabled = true
    expect(src.stroke.width).toBe(4)
    expect(src.audioReactive.enabled).toBe(false)
    expect(copy.animation._state).toBeUndefined()
    expect(copy.offCanvas).toBeUndefined()
    expect(src.animation._state).toEqual({ startTime: 123 })
  })

  it('Zwischenablage-Kopie (JSON) und alter Inhalt unter `text`', () => {
    const tg = target()
    const clip = JSON.parse(JSON.stringify(styledText()))
    expect(duplicateTextOnCanvas(tg, clip)!.content).toBe('Hallo Welt')
    expect(
      duplicateTextOnCanvas(tg, { type: 'text', text: 'Alt', relX: 0, relY: 0 })!.content,
    ).toBe('Alt')
  })

  it('kein angelegtes Objekt → null, kein Neuzeichnen', () => {
    const tg = { addText: vi.fn(() => null), redrawCallback: vi.fn() }
    expect(duplicateTextOnCanvas(tg, { type: 'text', content: 'x', relX: 0, relY: 0 })).toBeNull()
    expect(tg.redrawCallback).not.toHaveBeenCalled()
  })

  it('textDuplicateProps lässt ID/Typ weg', () => {
    const p = textDuplicateProps({ id: 1, type: 'text', relX: 0.1, relY: 0.2, color: '#fff' }, 0.1)
    expect(p).toEqual({ relX: 0.2, relY: 0.30000000000000004, color: '#fff' })
  })
})
