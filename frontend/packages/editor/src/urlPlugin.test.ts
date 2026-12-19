import { markdownLanguage, trimUrlTail } from '@akiym/mde-markdown'
import { describe, it, expect, vi, afterEach } from 'vitest'

import { editorHost } from './host.ts'
import { urlDecorationPlugin, urlPlugin } from './plugins.ts'
import {
  createDecorationView,
  destroyDecorationViews,
  pluginDecorations,
  rangesWithClass,
} from './test/decorations.ts'

function linkRanges(doc: string): [number, number][] {
  const view = createDecorationView(doc, [markdownLanguage(), urlPlugin])
  return rangesWithClass(pluginDecorations(view, urlDecorationPlugin), 'cm-url-link')
}

afterEach(() => {
  destroyDecorationViews()
})

describe('trimUrlTail', () => {
  it('末尾の句読点を取り除く', () => {
    expect(trimUrlTail('https://example.com/a.')).toBe('https://example.com/a')
    expect(trimUrlTail('https://example.com/a,')).toBe('https://example.com/a')
    expect(trimUrlTail('https://example.com/a;')).toBe('https://example.com/a')
    expect(trimUrlTail('https://example.com/a!')).toBe('https://example.com/a')
    expect(trimUrlTail('https://example.com/a?')).toBe('https://example.com/a')
  })

  it('末尾の閉じ括弧・引用符を取り除く', () => {
    expect(trimUrlTail('https://example.com/a]')).toBe('https://example.com/a')
    expect(trimUrlTail('https://example.com/a}')).toBe('https://example.com/a')
    expect(trimUrlTail('https://example.com/a"')).toBe('https://example.com/a')
    expect(trimUrlTail("https://example.com/a'")).toBe('https://example.com/a')
    expect(trimUrlTail('https://example.com/a>')).toBe('https://example.com/a')
  })

  it('連続した末尾記号をまとめて取り除く', () => {
    expect(trimUrlTail('https://example.com/a.,!')).toBe('https://example.com/a')
  })

  it('括弧が対応している場合は末尾の閉じ括弧を残す', () => {
    expect(trimUrlTail('https://ja.wikipedia.org/wiki/Foo_(bar)')).toBe(
      'https://ja.wikipedia.org/wiki/Foo_(bar)',
    )
  })

  it('閉じ括弧が多い場合は末尾の閉じ括弧を取り除く', () => {
    expect(trimUrlTail('https://example.com/a)')).toBe('https://example.com/a')
  })

  it('対応する括弧の後ろの句読点だけを取り除く', () => {
    expect(trimUrlTail('https://example.com/a_(b).')).toBe('https://example.com/a_(b)')
  })

  it('余分な閉じ括弧だけを取り除いて対応分は残す', () => {
    expect(trimUrlTail('https://example.com/a_(b))')).toBe('https://example.com/a_(b)')
  })

  it('取り除く対象がないURLはそのまま返す', () => {
    expect(trimUrlTail('https://example.com/a')).toBe('https://example.com/a')
  })
})

describe('urlPlugin', () => {
  it('本文中のURLを末尾の句読点を除いてリンクにする', () => {
    expect(linkRanges('see https://example.com/a. now')).toEqual([[4, 25]])
  })

  it('インラインコード内のURLはリンクにしない', () => {
    expect(linkRanges('`https://a.example` https://b.example')).toEqual([[20, 37]])
  })

  it('Markdownリンクの括弧内のURLはリンクにしない', () => {
    expect(linkRanges('[a](https://example.com)')).toEqual([])
  })

  describe('クリック', () => {
    const doc = 'see https://example.com now'

    function createView() {
      const openUrl = vi.fn()
      const view = createDecorationView(doc, [urlPlugin, editorHost.of({ openUrl })])
      return { view, openUrl }
    }

    function mousedown(view: ReturnType<typeof createView>['view'], metaKey: boolean) {
      const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true, metaKey })
      view.contentDOM.dispatchEvent(event)
      return event
    }

    it('metaキー付きでURLをクリックするとホストで開く', () => {
      const { view, openUrl } = createView()
      vi.spyOn(view, 'posAtCoords').mockReturnValue(doc.indexOf('example'))

      const event = mousedown(view, true)

      expect(openUrl).toHaveBeenCalledWith('https://example.com')
      expect(event.defaultPrevented).toBe(true)
    })

    it('metaキーなしのクリックでは開かない', () => {
      const { view, openUrl } = createView()
      vi.spyOn(view, 'posAtCoords').mockReturnValue(doc.indexOf('example'))

      mousedown(view, false)

      expect(openUrl).not.toHaveBeenCalled()
    })

    it('URL外のクリックでは開かない', () => {
      const { view, openUrl } = createView()
      vi.spyOn(view, 'posAtCoords').mockReturnValue(doc.indexOf('now'))

      mousedown(view, true)

      expect(openUrl).not.toHaveBeenCalled()
    })
  })

  describe('metaキーの押下状態', () => {
    it('Metaキーを押している間だけcm-meta-heldクラスが付く', () => {
      const view = createDecorationView('text', [urlPlugin])

      view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Meta', bubbles: true }))
      expect(view.dom.classList.contains('cm-meta-held')).toBe(true)

      view.contentDOM.dispatchEvent(new KeyboardEvent('keyup', { key: 'Meta', bubbles: true }))
      expect(view.dom.classList.contains('cm-meta-held')).toBe(false)
    })

    it('フォーカスを失うとcm-meta-heldクラスが外れる', () => {
      const view = createDecorationView('text', [urlPlugin])
      view.contentDOM.dispatchEvent(new KeyboardEvent('keydown', { key: 'Meta', bubbles: true }))

      view.contentDOM.dispatchEvent(new FocusEvent('blur'))

      expect(view.dom.classList.contains('cm-meta-held')).toBe(false)
    })
  })
})
