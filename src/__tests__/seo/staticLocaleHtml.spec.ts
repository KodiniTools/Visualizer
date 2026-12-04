import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { renderStaticLocaleHtml, staticLocaleFileName } from '../../lib/staticLocaleHtml'
import { SITE_BASE, appSeo, blogSeo, landingSeo } from '../../router/routeSeo'
import type { RouteHeadMeta } from '../../router/seoHead'
import de from '../../lib/i18n/de'
import en from '../../lib/i18n/en'

// Echte Vorlage: Die Variante muss mit der aktuellen index.html funktionieren.
const template = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8')

const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html')
const metaContent = (doc: Document, selector: string) =>
  doc.querySelector(selector)?.getAttribute('content')

describe('staticLocaleFileName', () => {
  it.each([
    [`${SITE_BASE}/`, 'index.en.html'],
    [`${SITE_BASE}/app`, 'app.en.html'],
    [`${SITE_BASE}/blog`, 'blog.en.html'],
  ])('%s → %s', (canonical, file) => {
    expect(staticLocaleFileName(canonical, SITE_BASE, 'en')).toBe(file)
  })

  it('lehnt fremde Basis und ungültige Pfade ab', () => {
    expect(() => staticLocaleFileName('https://example.com/app', SITE_BASE, 'en')).toThrow()
    expect(() => staticLocaleFileName(`${SITE_BASE}/../x`, SITE_BASE, 'en')).toThrow()
  })
})

describe('renderStaticLocaleHtml (en)', () => {
  it.each([
    ['/', landingSeo],
    ['/app', appSeo],
    ['/blog', blogSeo],
  ] as [string, RouteHeadMeta][])(
    '%s: lang, Titel, Description, Canonical, hreflang',
    (_p, meta) => {
      const doc = parse(renderStaticLocaleHtml(template, meta, 'en'))
      const canonical = `${meta.canonical}?lang=en`

      expect(doc.documentElement.getAttribute('lang')).toBe('en')
      expect(doc.title).toBe(meta.en!.title)
      expect(metaContent(doc, 'meta[name="description"]')).toBe(meta.en!.description)
      expect(metaContent(doc, 'meta[name="robots"]')).toBe('index, follow')
      expect(doc.querySelectorAll('link[rel="canonical"]')).toHaveLength(1)
      expect(doc.querySelector('link[rel="canonical"]')!.getAttribute('href')).toBe(canonical)
      expect(
        [...doc.querySelectorAll('link[rel="alternate"][hreflang]')].map((l) => [
          l.getAttribute('hreflang'),
          l.getAttribute('href'),
        ]),
      ).toEqual([
        ['de', meta.canonical],
        ['en', canonical],
        ['x-default', meta.canonical],
      ])
      expect(metaContent(doc, 'meta[property="og:url"]')).toBe(canonical)
      expect(metaContent(doc, 'meta[name="twitter:url"]')).toBe(canonical)
      expect(metaContent(doc, 'meta[property="og:title"]')).toBe(meta.en!.title)
      expect(metaContent(doc, 'meta[property="og:description"]')).toBe(meta.en!.description)
      expect(metaContent(doc, 'meta[name="twitter:title"]')).toBe(meta.en!.title)
      expect(metaContent(doc, 'meta[property="og:locale"]')).toBe('en_US')
      expect(metaContent(doc, 'meta[property="og:locale:alternate"]')).toBe('de_DE')
      expect(doc.querySelector('noscript p')!.textContent).toMatch(/enable JavaScript/)
    },
  )

  it('FAQ-JSON-LD nur auf der Landingpage', () => {
    expect(renderStaticLocaleHtml(template, landingSeo, 'en')).toContain('id="ld-faq"')
    expect(renderStaticLocaleHtml(template, appSeo, 'en')).not.toContain('id="ld-faq"')
    expect(renderStaticLocaleHtml(template, blogSeo, 'en')).not.toContain('id="ld-faq"')
  })

  it('lässt Skripte, SSI-Includes und Mount-Punkt unverändert', () => {
    const out = renderStaticLocaleHtml(template, appSeo, 'en')
    expect(out).toContain('<!--#include virtual="/partials/nav.html" -->')
    expect(out).toContain(`<div id="app"><h1>${appSeo.en!.h1}</h1></div>`)
    expect(out).toContain('src="/src/main.ts"')
    expect(out).not.toMatch(/googletagmanager|GTM-/)
  })

  it('escaped Sonderzeichen in Attributen und Titel', () => {
    const meta = { ...appSeo, en: { title: 'A & "B" <C>', description: 'x "y"' } }
    const out = renderStaticLocaleHtml(template, meta, 'en')
    expect(out).toContain('<title>A &amp; &quot;B&quot; &lt;C&gt;</title>')
    expect(out).toContain('<meta name="description" content="x &quot;y&quot;">')
  })

  it('noindex-Seite: Canonical ja, hreflang nein', () => {
    const meta = { ...appSeo, robots: 'noindex, follow' }
    const doc = parse(renderStaticLocaleHtml(template, meta, 'en'))
    expect(doc.querySelector('link[rel="canonical"]')).not.toBeNull()
    expect(doc.querySelectorAll('link[rel="alternate"][hreflang]')).toHaveLength(0)
  })

  it('bricht ab statt halb übersetztes HTML zu liefern', () => {
    expect(() => renderStaticLocaleHtml(template, { canonical: `${SITE_BASE}/x` }, 'en')).toThrow()
    expect(() =>
      renderStaticLocaleHtml('<html lang="de"><head></head></html>', appSeo, 'en'),
    ).toThrow()
    const withCanonical = template.replace('</head>', '<link rel="canonical" href="x"></head>')
    expect(() => renderStaticLocaleHtml(withCanonical, appSeo, 'en')).toThrow(/doppeln/)
  })

  it('die deutsche Vorlage bleibt unverändert (keine Mutation, kein statisches Canonical)', () => {
    const before = template
    renderStaticLocaleHtml(template, landingSeo, 'en')
    expect(template).toBe(before)
    expect(template).toMatch(/<html lang="de">/)
    expect(template).not.toMatch(/rel="canonical"/)
  })
})

describe('renderStaticLocaleHtml (de, Unterseite /blog)', () => {
  it('schreibt blog.de.html mit eigenem Titel und Canonical auf /visualizer/blog', () => {
    expect(staticLocaleFileName(blogSeo.canonical!, SITE_BASE, 'de')).toBe('blog.de.html')
    const doc = parse(renderStaticLocaleHtml(template, blogSeo, 'de'))
    expect(doc.documentElement.getAttribute('lang')).toBe('de')
    expect(doc.title).toBe(blogSeo.title)
    expect(doc.title).not.toBe(landingSeo.title)
    expect(metaContent(doc, 'meta[name="description"]')).toBe(blogSeo.description)
    expect(metaContent(doc, 'meta[property="og:locale"]')).toBe('de_DE')
    expect(doc.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
      `${SITE_BASE}/blog`,
    )
    expect(doc.querySelector('link[rel="alternate"][hreflang="en"]')?.getAttribute('href')).toBe(
      `${SITE_BASE}/blog?lang=en`,
    )
  })
})

describe('H1 im Roh-HTML und Titellänge', () => {
  const h1s = (html: string) => [...html.matchAll(/<h1>([^<]*)<\/h1>/g)].map((m) => m[1])
  const escape = (v: string) => v.replace(/&/g, '&amp;')

  it('index.html trägt die deutsche Start-H1 aus den Übersetzungen', () => {
    expect(h1s(template)).toEqual([landingSeo.h1])
    expect(landingSeo.h1).toBe(de.hero.badge)
    expect(landingSeo.en!.h1).toBe(en.hero.badge)
  })

  it('Blog-H1 entspricht den Übersetzungen', () => {
    expect(blogSeo.h1).toBe(de.blog.hero.title)
    expect(blogSeo.en!.h1).toBe(en.blog.hero.title)
  })

  it.each([
    ['/', landingSeo],
    ['/app', appSeo],
    ['/blog', blogSeo],
  ] as [string, RouteHeadMeta][])('%s: genau eine H1 je Sprachvariante', (_p, meta) => {
    expect(h1s(renderStaticLocaleHtml(template, meta, 'en'))).toEqual([escape(meta.en!.h1!)])
    if (meta.en && meta === blogSeo) {
      expect(h1s(renderStaticLocaleHtml(template, meta, 'de'))).toEqual([escape(meta.h1!)])
    }
  })

  it('alle Titel halten höchstens 65 Zeichen (escaped)', () => {
    for (const meta of [landingSeo, blogSeo, appSeo]) {
      for (const title of [meta.title!, meta.en!.title!]) {
        expect(title.replace(/&/g, '&amp;').length, title).toBeLessThanOrEqual(65)
      }
    }
  })

  it('Container mit fremdem Inhalt bricht ab', () => {
    const broken = template.replace('<div id="app">', '<div id="app"><p>x</p>')
    expect(() => renderStaticLocaleHtml(broken, appSeo, 'en')).toThrow(/app/)
  })
})
