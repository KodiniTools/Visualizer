import { onMounted, onUnmounted, type Ref } from 'vue'

/**
 * Misst die Breite der sichtbaren Seiten-Scrollleiste und stellt sie dem
 * Seitenwurzel-Element als CSS-Variable `--lp-scrollbar-w` bereit.
 *
 * Hintergrund: Die Landing- und Unterseiten scrollen in `body` bzw. in der
 * Seitenwurzel, nicht im Fenster. Ein `position: fixed`-Kopf mit `right: 0`
 * überdeckt dann die Scrollleiste. Mit `right: var(--lp-scrollbar-w, 0px)`
 * endet der Kopf links davon. Overlay-Scrollleisten (Touch, macOS) ergeben 0.
 */
export function useScrollbarOffset(rootRef: Ref<HTMLElement | null>) {
  let observer: ResizeObserver | null = null

  function measure(): number {
    const root = rootRef.value
    const candidates: HTMLElement[] = [document.body, document.documentElement]
    if (root) candidates.push(root)
    let width = Math.max(0, window.innerWidth - document.documentElement.clientWidth)
    for (const el of candidates) {
      width = Math.max(width, el.offsetWidth - el.clientWidth)
    }
    return width
  }

  function update() {
    const root = rootRef.value
    if (!root) return
    root.style.setProperty('--lp-scrollbar-w', `${measure()}px`)
  }

  onMounted(() => {
    update()
    window.addEventListener('resize', update)
    if (typeof ResizeObserver !== 'undefined') {
      // Der Inhalt ändert sich (Sprache, Laden, FAQ): die Scrollleiste kann
      // dadurch erscheinen oder verschwinden, ohne dass das Fenster sich ändert.
      observer = new ResizeObserver(update)
      if (rootRef.value) observer.observe(rootRef.value)
      observer.observe(document.body)
    }
  })

  onUnmounted(() => {
    window.removeEventListener('resize', update)
    observer?.disconnect()
    observer = null
  })

  return { update }
}
