// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { KeyboardShortcuts } from '../../lib/keyboardShortcuts'
import { stub } from '../helpers/canvasStubs'

/** Canvas ohne Auswahl: Tasten für Player/Raster greifen nicht darauf zu */
const idleCanvasManager = () => ({
  activeObject: null,
  deleteActiveObject: vi.fn(),
  addText: vi.fn(),
  setActiveObject: vi.fn(),
})

/**
 * Verhaltenstest für KeyboardShortcuts.
 *
 * 1. Zuordnungstabelle: Für jede Kombination aus Taste × Modifikatoren ×
 *    Zustand (Auswahl, Zwischenablage) wird protokolliert, welche Aktion
 *    ausgelöst wird und ob preventDefault() aufgerufen wird. Der Snapshot
 *    sichert die Priorität der Regeln (erste passende Regel gewinnt).
 * 2. Aktionen: Wirkung der einzelnen Aktionen auf Stores/Manager.
 */

const ACTIONS = [
  'togglePlayPause',
  'toggleMute',
  'previousTrack',
  'nextTrack',
  'deleteSelectedObject',
  'duplicateSelectedObject',
  'copySelectedObject',
  'pasteObject',
  'moveSelectedObject',
  'resizeSelectedObject',
  'toggleRecording',
  'prepareRecording',
  'toggleGrid',
  'deselectAll',
  'showHelp',
  'undo',
  'redo',
]

const KEYS = [
  'a',
  'A',
  'm',
  'M',
  'r',
  'p',
  'g',
  '?',
  ' ',
  'd',
  'c',
  'v',
  'z',
  'Z',
  'y',
  '1',
  'ä',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Delete',
  'Backspace',
  'Escape',
  'Enter',
  'Tab',
]

const MODIFIERS = {
  none: {},
  ctrl: { ctrlKey: true },
  meta: { metaKey: true },
  shift: { shiftKey: true },
  alt: { altKey: true },
  'ctrl+shift': { ctrlKey: true, shiftKey: true },
  'ctrl+alt': { ctrlKey: true, altKey: true },
}

const STATES = {
  leer: { activeObject: null, copied: null },
  text: { activeObject: { type: 'text' }, copied: null },
  bild: { activeObject: { type: 'image' }, copied: null },
  'leer+kopie': { activeObject: null, copied: { type: 'text' } },
  'bild+kopie': { activeObject: { type: 'image' }, copied: { type: 'image' } },
}

/** Ziel eines Tastendrucks (Element-Ausschnitt) */
interface FakeTarget {
  tagName: string
  isContentEditable?: boolean
}

/** Canvas-Objekt der Attrappe */
type FakeObj = { type: string } & Record<string, unknown>

/** Spionierbare Sicht auf die Aktionen */
type ActionSpyTarget = Record<string, (...args: unknown[]) => unknown>

function makeEvent(
  key: string,
  mods: Partial<Record<'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey', boolean>> = {},
  target: FakeTarget = { tagName: 'DIV', isContentEditable: false },
) {
  const event = {
    key,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    ...mods,
    target,
    defaultPrevented: false,
    preventDefault() {
      this.defaultPrevented = true
    },
  }
  return stub<KeyboardEvent>(event)
}

function makeShortcuts(canvasOverrides: Record<string, unknown> = {}) {
  const calls: string[] = []
  const rec =
    (name: string) =>
    (...args: unknown[]) =>
      calls.push(`${name}(${args.map((a) => JSON.stringify(a)).join(', ')})`)
  const stores = {
    playerStore: {
      isPlaying: false,
      isMuted: false,
      togglePlayPause: rec('player.togglePlayPause'),
      toggleMute: rec('player.toggleMute'),
      prevTrack: rec('player.prevTrack'),
      nextTrack: rec('player.nextTrack'),
    },
    recorderStore: {
      isRecording: false,
      isPrepared: false,
      prepareRecording: vi.fn(async () => calls.push('recorder.prepare')),
      startRecording: vi.fn(async () => calls.push('recorder.start')),
      stopRecording: vi.fn(async () => calls.push('recorder.stop')),
    },
    gridStore: { isVisible: false, toggleGrid: rec('grid.toggleGrid') },
    historyStore: { undo: rec('history.undo'), redo: rec('history.redo') },
  }
  const canvasManager: {
    activeObject: FakeObj | null
    isEditingText: boolean
    canvas: { width: number; height: number } | null
    [key: string]: unknown
  } = {
    activeObject: null,
    isEditingText: false,
    canvas: { width: 1000, height: 500 },
    deleteActiveObject: rec('cm.deleteActiveObject'),
    addText: rec('cm.addText'),
    setActiveObject: rec('cm.setActiveObject'),
    redrawCallback: rec('cm.redraw'),
    ...canvasOverrides,
  }
  const multiImageManager: { duplicateImage: (...args: unknown[]) => unknown } = {
    duplicateImage: rec('mim.duplicateImage'),
  }
  const ks = new KeyboardShortcuts(stub(stores), stub({ canvasManager, multiImageManager }))
  return { ks, calls, stores, canvasManager, multiImageManager }
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('KeyboardShortcuts – Zuordnung Taste → Aktion', () => {
  it('vollständige Tabelle (Taste × Modifikatoren × Zustand)', () => {
    const rows: string[] = []
    for (const [stateName, state] of Object.entries(STATES)) {
      for (const [modName, mods] of Object.entries(MODIFIERS)) {
        for (const key of KEYS) {
          const { ks, canvasManager } = makeShortcuts({ activeObject: state.activeObject })
          ks.copiedObject = stub(state.copied)
          const hit: string[] = []
          for (const name of ACTIONS) {
            vi.spyOn(stub<ActionSpyTarget>(ks), name).mockImplementation((...args) => {
              hit.push(`${name}(${args.map((a) => JSON.stringify(a)).join(', ')})`)
            })
          }
          const textEvents: string[] = []
          const onText = (e: Event) =>
            textEvents.push(`openTextEditorWithChar(${(e as CustomEvent).detail.char})`)
          window.addEventListener('openTextEditorWithChar', onText)
          const event = makeEvent(key, mods)
          ks.handleKeyDown(event)
          window.removeEventListener('openTextEditorWithChar', onText)
          void canvasManager
          const result = [...textEvents, ...hit].join(' ') || '–'
          rows.push(
            `${stateName.padEnd(10)} ${modName.padEnd(10)} ${JSON.stringify(key).padEnd(12)} → ${result}${event.defaultPrevented ? ' [prevent]' : ''}`,
          )
        }
      }
    }
    expect(rows).toMatchSnapshot()
  })

  it('ignoriert Eingabefelder, contenteditable, Text-Bearbeitung und deaktivierten Zustand', () => {
    const targets: FakeTarget[] = [
      { tagName: 'INPUT' },
      { tagName: 'TEXTAREA' },
      { tagName: 'DIV', isContentEditable: true },
    ]
    for (const target of targets) {
      const { ks, calls } = makeShortcuts()
      const event = makeEvent(' ', {}, target)
      ks.handleKeyDown(event)
      expect(calls).toEqual([])
      expect(event.defaultPrevented).toBe(false)
    }
    const editing = makeShortcuts({ isEditingText: true })
    editing.ks.handleKeyDown(makeEvent(' '))
    expect(editing.calls).toEqual([])

    const disabled = makeShortcuts()
    disabled.ks.isEnabled = false
    disabled.ks.handleKeyDown(makeEvent(' '))
    expect(disabled.calls).toEqual([])
  })

  it('enable/disable registrieren die Listener am document', () => {
    const { ks, calls } = makeShortcuts()
    ks.enable()
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', bubbles: true }))
    expect(calls).toEqual(['grid.toggleGrid()'])
    ks.destroy()
    expect(ks.isEnabled).toBe(false)
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', bubbles: true }))
    expect(calls).toEqual(['grid.toggleGrid()'])
  })
})

describe('KeyboardShortcuts – Aktionen', () => {
  it('Player', () => {
    const { ks, calls, stores } = makeShortcuts()
    ks.togglePlayPause()
    stores.playerStore.isPlaying = true
    ks.togglePlayPause()
    ks.toggleMute()
    ks.previousTrack()
    ks.nextTrack()
    expect(calls).toEqual([
      'player.togglePlayPause()',
      'player.togglePlayPause()',
      'player.toggleMute()',
      'player.prevTrack()',
      'player.nextTrack()',
    ])
  })

  it('Player-Aktionen rufen nur Funktionen, die der echte Player-Store hat', async () => {
    const { setActivePinia, createPinia } = await import('pinia')
    const { usePlayerStore } = await import('../../stores/playerStore')
    setActivePinia(createPinia())
    const playerStore = usePlayerStore()
    const ks = new KeyboardShortcuts(
      stub({ playerStore, gridStore: {} }),
      stub({ canvasManager: idleCanvasManager() }),
    )
    // ohne Titel: kein Fehler (vorher: „play/previousTrack/toggleMute is not a function“)
    expect(() => ks.togglePlayPause()).not.toThrow()
    expect(() => ks.previousTrack()).not.toThrow()
    expect(() => ks.nextTrack()).not.toThrow()
    expect(() => ks.toggleMute()).not.toThrow()
    expect(playerStore.isMuted).toBe(true)
    ks.toggleMute()
    expect(playerStore.isMuted).toBe(false)
  })

  it('Löschen, Auswahl aufheben (nur mit Auswahl)', () => {
    const { ks, calls, canvasManager } = makeShortcuts()
    ks.deleteSelectedObject()
    ks.deselectAll()
    expect(calls).toEqual([])
    canvasManager.activeObject = { type: 'text' }
    ks.deleteSelectedObject()
    ks.deselectAll()
    expect(calls).toEqual(['cm.deleteActiveObject()', 'cm.setActiveObject(null)'])
  })

  it('Duplizieren und Kopieren/Einfügen (Text + Bild)', () => {
    vi.spyOn(Date, 'now').mockReturnValue(777)
    const text = {
      type: 'text',
      text: 'Hallo',
      relX: 0.1,
      relY: 0.2,
      fontSize: 30,
      fontFamily: 'Arial',
      color: '#fff',
      align: 'center',
      fontWeight: 'bold',
      fontStyle: 'normal',
      textDecoration: 'none',
      shadow: { blur: 2 },
      extra: 'x',
    }
    const image = { type: 'image', id: 5, relX: 0.3, relY: 0.4, relWidth: 0.2, src: 'a.png' }
    const { ks, calls, canvasManager } = makeShortcuts({ activeObject: text })
    ks.duplicateSelectedObject()
    ks.copySelectedObject()
    text.relX = 0.9 // Kopie ist unabhängig vom Original
    ks.pasteObject()
    canvasManager.activeObject = image
    ks.duplicateSelectedObject()
    ks.copySelectedObject()
    ks.pasteObject()
    canvasManager.activeObject = { type: 'video' }
    ks.duplicateSelectedObject()
    canvasManager.activeObject = null
    ks.duplicateSelectedObject()
    ks.copySelectedObject()
    ks.copiedObject = null
    ks.pasteObject()
    expect(calls).toMatchSnapshot()
  })

  it('Bild: Duplizieren und Einfügen geben das Bild-Element weiter (nicht per JSON verloren)', () => {
    const el = { width: 200, height: 100, src: 'a.png' }
    const image = {
      type: 'image',
      id: 5,
      relX: 0.3,
      relY: 0.4,
      relWidth: 0.2,
      relHeight: 0.1,
      imageObject: el,
    }
    const { ks, canvasManager, multiImageManager } = makeShortcuts({ activeObject: image })
    multiImageManager.duplicateImage = vi.fn()
    ks.duplicateSelectedObject()
    expect(multiImageManager.duplicateImage).toHaveBeenLastCalledWith(image, 0.05)
    ks.copySelectedObject()
    image.relX = 0.9 // Kopie ist unabhängig vom Original
    canvasManager.activeObject = null
    ks.pasteObject()
    const [pasted, offset] = vi.mocked(multiImageManager.duplicateImage).mock.calls.at(-1) as [
      FakeObj,
      number,
    ]
    expect(offset).toBe(0.05)
    expect(pasted).not.toBe(image)
    expect(pasted.relX).toBe(0.3)
    expect(pasted.imageObject).toBe(el)
  })

  it('Verschieben (5/20 px) – nicht für Hintergründe', () => {
    const { ks, calls, canvasManager } = makeShortcuts()
    const obj = { type: 'text', relX: 0.5, relY: 0.5 }
    canvasManager.activeObject = obj
    for (const dir of ['arrowup', 'arrowdown', 'arrowleft', 'arrowright']) {
      ks.moveSelectedObject(dir)
      ks.moveSelectedObject(dir, true)
    }
    ks.moveSelectedObject('arrowup', true)
    expect(obj.relX).toBeCloseTo(0.5)
    expect(obj.relY).toBeCloseTo(0.5 - 20 / 500)
    for (const type of ['background', 'workspace-background']) {
      canvasManager.activeObject = { type, relX: 0, relY: 0 }
      ks.moveSelectedObject('arrowdown')
      expect(canvasManager.activeObject!.relY).toBe(0)
    }
    canvasManager.activeObject = obj
    canvasManager.canvas = null
    ks.moveSelectedObject('arrowdown')
    expect(calls.filter((c) => c === 'cm.redraw()')).toHaveLength(9)
  })

  it('Größe ändern mit Seitenverhältnis und Mindestgröße – Bilder', () => {
    const { ks, calls, canvasManager } = makeShortcuts()
    const img = {
      type: 'image',
      relWidth: 0.2,
      relHeight: 0.1,
      imageObject: { width: 400, height: 100 },
    }
    canvasManager.activeObject = img
    const snaps: number[][] = []
    for (const [dir, fast] of [
      ['arrowdown', false],
      ['arrowup', true],
      ['arrowright', false],
      ['arrowleft', true],
    ] as [string, boolean][]) {
      ks.resizeSelectedObject(dir, fast)
      snaps.push([img.relWidth, img.relHeight].map((v) => Math.round(v * 1e6) / 1e6))
    }
    // Mindestgröße 10 px
    for (let i = 0; i < 40; i++) ks.resizeSelectedObject('arrowleft', true)
    snaps.push([img.relWidth, img.relHeight].map((v) => Math.round(v * 1e6) / 1e6))
    expect(snaps).toMatchSnapshot()

    // Hintergründe werden nicht skaliert
    const bg = { type: 'background', relWidth: 1, relHeight: 1 }
    canvasManager.activeObject = bg
    ks.resizeSelectedObject('arrowdown')
    expect(bg.relHeight).toBe(1)
    expect(calls.filter((c) => c === 'cm.redraw()')).toHaveLength(44)
  })

  it('Strg+Pfeile ändern die Größe von Texten samt Schriftgröße', () => {
    const { ks, calls, canvasManager } = makeShortcuts()
    const { width, height } = canvasManager.canvas!
    // 200 × 50 px, Schrift 40 px
    const text = {
      type: 'text',
      relX: 0.1,
      relY: 0.2,
      relWidth: 200 / width,
      relHeight: 50 / height,
      fontSize: 40,
    }
    canvasManager.activeObject = text
    const px = () => [text.relWidth * width, text.relHeight * height, text.fontSize]

    // Pfeil runter: Höhe +5 px, Breite und Schrift im selben Verhältnis
    ks.resizeSelectedObject('arrowdown')
    expect(px()[1]).toBeCloseTo(55)
    expect(px()[0]).toBeCloseTo(220)
    expect(px()[2]).toBeCloseTo(44)
    // Pfeil hoch: Höhe −5 px → zurück auf 50 px
    ks.resizeSelectedObject('arrowup')
    expect(px()[1]).toBeCloseTo(50)
    expect(px()[2]).toBeCloseTo(40)
    // Rechts mit Shift: Breite +20 px
    ks.resizeSelectedObject('arrowright', true)
    expect(px()[0]).toBeCloseTo(220)
    expect(px()[2]).toBeCloseTo(44)
    // Position bleibt
    expect(text.relX).toBe(0.1)
    expect(text.relY).toBe(0.2)

    // Mindest-Schriftgröße 8 px: weiter verkleinern bleibt stehen
    for (let i = 0; i < 100; i++) ks.resizeSelectedObject('arrowleft', true)
    expect(text.fontSize).toBeGreaterThanOrEqual(8)
    expect(Number.isInteger(text.fontSize)).toBe(true)

    // Ganzzahlige Pixel-Schrift, Bounds folgen ihr: 37 px × 55/50 = 40,7 → 41 px
    const odd = { type: 'text', relX: 0, relY: 0, relWidth: 0.2, relHeight: 0.1, fontSize: 37 }
    canvasManager.activeObject = odd
    ks.resizeSelectedObject('arrowdown')
    expect(odd.fontSize).toBe(41)
    expect(odd.relHeight).toBeCloseTo(0.1 * (41 / 37))
    expect(odd.relWidth).toBeCloseTo(0.2 * (41 / 37))
    expect(text.relWidth).toBeGreaterThan(0)

    // Relative Schriftgröße (≤ 1 = Anteil der Canvas-Höhe) skaliert ebenso
    const rel = { type: 'text', relX: 0, relY: 0, relWidth: 0.4, relHeight: 0.1, fontSize: 0.08 }
    canvasManager.activeObject = rel
    ks.resizeSelectedObject('arrowdown')
    expect(rel.fontSize).toBeCloseTo(0.08 * ((0.1 * height + 5) / (0.1 * height)))

    // Leerer/ungemessener Text bleibt unverändert
    const empty = { type: 'text', relX: 0, relY: 0, relWidth: 0, relHeight: 0, fontSize: 40 }
    canvasManager.activeObject = empty
    ks.resizeSelectedObject('arrowdown')
    expect(empty.fontSize).toBe(40)
    expect(calls.filter((c) => c === 'cm.redraw()').length).toBeGreaterThan(0)
  })

  it('Aufnahme vorbereiten/starten/stoppen', async () => {
    const { ks, calls, stores } = makeShortcuts()
    await ks.toggleRecording()
    expect(console.warn).toHaveBeenCalled()
    await ks.prepareRecording()
    stores.recorderStore.isPrepared = true
    await ks.toggleRecording()
    stores.recorderStore.isRecording = true
    await ks.toggleRecording()
    stores.recorderStore.prepareRecording.mockRejectedValueOnce(new Error('nein'))
    await ks.prepareRecording()
    expect(console.error).toHaveBeenCalled()
    expect(calls).toEqual(['recorder.prepare', 'recorder.start', 'recorder.stop'])
  })

  it('P/R übergeben an ein offenes Aufnahme-Fenster statt den Store direkt zu steuern', async () => {
    const { ks, calls, stores } = makeShortcuts()
    stores.recorderStore.isPrepared = true
    const seen: string[] = []
    const panel = (e: Event) => {
      seen.push((e as CustomEvent<{ action: string }>).detail.action)
      e.preventDefault()
    }
    window.addEventListener('visualizer:recorder-shortcut', panel)
    try {
      await ks.prepareRecording()
      await ks.toggleRecording()
    } finally {
      window.removeEventListener('visualizer:recorder-shortcut', panel)
    }
    expect(seen).toEqual(['prepare', 'toggle'])
    expect(calls).toEqual([])
  })

  it('Taste G schaltet das Raster des echten Grid-Stores um', async () => {
    const { setActivePinia, createPinia } = await import('pinia')
    const { useGridStore } = await import('../../stores/gridStore')
    setActivePinia(createPinia())
    const gridStore = useGridStore()
    const before = gridStore.isVisible
    const ks = new KeyboardShortcuts(stub({ gridStore }), {
      canvasManager: idleCanvasManager(),
    })
    // vorher: „this.gridStore.toggle is not a function“
    ks.handleKeyDown(makeEvent('g'))
    expect(gridStore.isVisible).toBe(!before)
    ks.handleKeyDown(makeEvent('g'))
    expect(gridStore.isVisible).toBe(before)
  })

  it('Raster, Hilfe, Undo/Redo (auch ohne History-Store)', () => {
    const { ks, calls } = makeShortcuts()
    const help = vi.fn()
    window.addEventListener('toggleKeyboardHelp', help)
    ks.toggleGrid()
    ks.showHelp()
    ks.undo()
    ks.redo()
    window.removeEventListener('toggleKeyboardHelp', help)
    expect(help).toHaveBeenCalledTimes(1)
    expect(calls).toEqual(['grid.toggleGrid()', 'history.undo()', 'history.redo()'])

    ks.historyStore = null
    ks.undo()
    ks.redo()
    expect(console.warn).toHaveBeenCalledTimes(2)
  })

  it('Shortcut-Liste und Konsolenausgabe', () => {
    const { ks } = makeShortcuts()
    expect(ks.getShortcutList()).toMatchSnapshot()
    ks.printShortcuts()
    expect(vi.mocked(console.log).mock.calls.map((c) => c.join(' '))).toMatchSnapshot()
  })
})

describe('KeyboardShortcuts – Shortcut-Liste', () => {
  it('liefert je Aufruf eine eigene, veränderbare Kopie', () => {
    const { ks } = makeShortcuts()
    const a = ks.getShortcutList()
    a.Player!.Space = 'geändert'
    a.Neu = {}
    expect(ks.getShortcutList().Player!.Space).toBe('Play/Pause')
    expect(ks.getShortcutList().Neu).toBeUndefined()
  })
})
