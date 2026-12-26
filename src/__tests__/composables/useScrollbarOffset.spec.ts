// @vitest-environment jsdom
// Regression: Der fixierte Seitenkopf überdeckte die Scrollleiste der Landing-
// und Unterseiten. Die Breite der Leiste wird als `--lp-scrollbar-w` bereitgestellt.
import { describe, it, expect } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { useScrollbarOffset } from '../../composables/useScrollbarOffset'

function mountWithScrollbar(offsetWidth: number, clientWidth: number) {
  const Comp = defineComponent({
    setup() {
      const root = ref<HTMLElement | null>(null)
      useScrollbarOffset(root)
      return () => h('div', { ref: root, class: 'page' })
    },
  })
  const el = document.createElement('div')
  document.body.appendChild(el)
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
    configurable: true,
    get: () => offsetWidth,
  })
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', {
    configurable: true,
    get: () => clientWidth,
  })
  return mount(Comp, { attachTo: el })
}

describe('useScrollbarOffset', () => {
  it('setzt die Breite der Scrollleiste als CSS-Variable', () => {
    const w = mountWithScrollbar(1400, 1383)
    expect((w.element as HTMLElement).style.getPropertyValue('--lp-scrollbar-w')).toBe('17px')
    w.unmount()
  })

  it('ergibt 0px ohne sichtbare Scrollleiste (Overlay/Touch)', () => {
    const w = mountWithScrollbar(1400, 1400)
    expect((w.element as HTMLElement).style.getPropertyValue('--lp-scrollbar-w')).toBe('0px')
    w.unmount()
  })
})
