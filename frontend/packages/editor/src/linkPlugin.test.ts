import { markdown } from '@codemirror/lang-markdown'
import { describe, it, expect, afterEach, vi } from 'vitest'

import { editorFocusField } from './editorFocus.ts'
import { editorHost } from './host.ts'
import { imagePlugin, linkPlugin, tablePlugin } from './plugins.ts'
import {
  createDecorationView,
  destroyDecorationViews,
  pluginDecorations,
  widgetRanges,
} from './test/decorations.ts'

function decorationsFor(doc: string, options: Parameters<typeof createDecorationView>[2] = {}) {
  const view = createDecorationView(doc, [markdown(), linkPlugin], options)
  return pluginDecorations(view, linkPlugin)
}

afterEach(() => {
  destroyDecorationViews()
})

describe('linkPlugin', () => {
  it('http/httpsのリンクをウィジェットで置き換える', () => {
    expect(widgetRanges(decorationsFor('[text](https://example.com)'))).toEqual([[0, 27]])
    expect(widgetRanges(decorationsFor('[text](http://example.com)'))).toEqual([[0, 26]])
  })

  it('タイトル付きのリンクも置き換える', () => {
    expect(widgetRanges(decorationsFor('[text](https://example.com "title")'))).toEqual([[0, 35]])
  })

  it('1行に複数のリンクがあればすべて置き換える', () => {
    const doc = '[a](https://a.example) and [b](https://b.example)'

    expect(widgetRanges(decorationsFor(doc))).toEqual([
      [0, 22],
      [27, 49],
    ])
  })

  it('http以外のスキームは置き換えない', () => {
    expect(decorationsFor('[text](ftp://example.com)')).toEqual([])
    expect(decorationsFor('[text](javascript:alert(1))')).toEqual([])
  })

  it('相対パスのリンクは置き換えない', () => {
    expect(decorationsFor('[text](./other.md)')).toEqual([])
  })

  it('画像は置き換えない', () => {
    expect(decorationsFor('![alt](https://example.com/a.png)')).toEqual([])
  })

  it('フォーカスがある場合はカーソル行のリンクを置き換えない', () => {
    const infos = decorationsFor('[a](https://a.example)\n[b](https://b.example)', {
      cursorLine: 1,
      focus: true,
    })

    expect(widgetRanges(infos)).toEqual([[23, 45]])
  })

  it('フォーカスがない場合はカーソル行でも置き換える', () => {
    const infos = decorationsFor('[a](https://a.example)', { cursorLine: 1 })

    expect(widgetRanges(infos)).toEqual([[0, 22]])
  })

  it('コードフェンス内のリンクは置き換えない', () => {
    expect(decorationsFor('```\n[a](https://a.example)\n```')).toEqual([])
  })
})

describe('widget の中の <a> は既定の遷移をさせない', () => {
  // 遷移すると webview がアプリごと外部のページに置き換わる
  const click = (el: Element, metaKey: boolean) => {
    const e = new MouseEvent('click', { bubbles: true, cancelable: true, metaKey })
    el.dispatchEvent(e)
    return e.defaultPrevented
  }
  const table = (cell: string) => `text\n\n| a |\n|---|\n| ${cell} |`

  it.each([
    ['リンク', '[text](https://example.com)', [linkPlugin], '.cm-markdown-link'],
    ['http の画像', 'x ![a](https://example.com/a.png)', [imagePlugin], '.cm-markdown-image'],
    ['ローカルの画像', 'x ![a](img/a.png)', [imagePlugin], '.cm-markdown-image'],
    ['表の中のリンク', table('[text](https://example.com)'), [tablePlugin], '.cm-markdown-link'],
    ['表の中の URL', table('https://example.com'), [tablePlugin], '.cm-url-link'],
    ['表の中の画像', table('![a](https://example.com/a.png)'), [tablePlugin], '.cm-markdown-image'],
  ] as const)('%s', (_name, doc, plugins, selector) => {
    const view = createDecorationView(doc, [markdown(), editorFocusField, ...plugins])
    const el = view.dom.querySelector(selector)!
    expect(el.closest('a')).not.toBeNull()
    expect(click(el, true)).toBe(true)
    expect(click(el, false)).toBe(true)
  })
})

describe('表の中の Cmd+クリック', () => {
  const metaMousedown = (doc: string, selector: string) => {
    const openUrl = vi.fn()
    const view = createDecorationView(`text\n\n| a |\n|---|\n| ${doc} |`, [
      markdown(),
      editorFocusField,
      editorHost.of({ openUrl }),
      tablePlugin,
    ])
    const e = new MouseEvent('mousedown', { bubbles: true, cancelable: true, metaKey: true })
    view.dom.querySelector(selector)!.dispatchEvent(e)
    return openUrl
  }

  it.each([
    ['リンク', '[text](https://example.com/a)', '.cm-markdown-link', 'https://example.com/a'],
    [
      'リンクの中の強調',
      '[**text**](https://example.com/a)',
      '.cm-markdown-link strong, .cm-markdown-link span',
      'https://example.com/a',
    ],
    ['URL', 'https://example.com/b', '.cm-url-link', 'https://example.com/b'],
    [
      'http の画像',
      '![a](https://example.com/c.png)',
      '.cm-markdown-image',
      'https://example.com/c.png',
    ],
  ] as const)('%s を openUrl で開く', (_name, doc, selector, url) => {
    expect(metaMousedown(doc, selector)).toHaveBeenCalledExactlyOnceWith(url)
  })

  it('ローカルの画像は openUrl に渡さない', () => {
    expect(metaMousedown('![a](img/a.png)', '.cm-markdown-image')).not.toHaveBeenCalled()
  })

  it('リンク以外のセルでは何もしない', () => {
    expect(metaMousedown('plain', 'td')).not.toHaveBeenCalled()
  })
})
