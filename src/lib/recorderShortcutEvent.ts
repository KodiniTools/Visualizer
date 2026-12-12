/**
 * Tastenkürzel P/R für die Aufnahme: Die Tastatur-Steuerung sendet dieses
 * Ereignis (abbrechbar). Ist das Fenster „Aufnahme & Export“ offen, übernimmt
 * das RecorderPanel (preventDefault) und nutzt dieselben Abläufe wie die Knöpfe.
 */
export const RECORDER_SHORTCUT_EVENT = 'visualizer:recorder-shortcut'

export type RecorderShortcutAction = 'prepare' | 'toggle'

export interface RecorderShortcutDetail {
  action: RecorderShortcutAction
}
