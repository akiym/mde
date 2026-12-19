import type { EditorView } from '@codemirror/view'

import { markdown } from '@codemirror/lang-markdown'
import { describe, it, expect, vi, afterEach } from 'vitest'

import { editorFocusField, setEditorFocusEffect } from './editorFocus.ts'
import { editorHost } from './host.ts'
import { mermaidPlugin } from './plugins.ts'
import {
  createDecorationView,
  decorationInfos,
  destroyDecorationViews,
  widgetRanges,
} from './test/decorations.ts'

const DIAGRAM = '```mermaid\ngraph TD\nA-->B\n```'

function viewFor(doc: string, options: Parameters<typeof createDecorationView>[2] = {}) {
  return createDecorationView(doc, [markdown(), editorFocusField, mermaidPlugin], options)
}

function blockRanges(view: EditorView) {
  return widgetRanges(decorationInfos(view.state.field(mermaidPlugin)))
}

afterEach(() => {
  destroyDecorationViews()
})

describe('mermaid ブロックの検出', () => {
  it('mermaid フェンスをウィジェットに置き換える', () => {
    expect(blockRanges(viewFor(`text\n\n${DIAGRAM}`))).toEqual([[6, 6 + DIAGRAM.length]])
  })

  it('言語名の大文字小文字と前後の空白は無視する', () => {
    const doc = 'text\n\n```Mermaid  \ngraph TD\nA-->B\n```'

    expect(blockRanges(viewFor(doc))).toEqual([[6, doc.length]])
  })

  it('本文が空のフェンスは置き換えない', () => {
    expect(blockRanges(viewFor('text\n\n```mermaid\n```'))).toEqual([])
  })

  it('mermaid 以外のフェンスは置き換えない', () => {
    expect(blockRanges(viewFor('text\n\n```js\ngraph TD\n```'))).toEqual([])
  })

  it('カーソルがブロックの中にある場合は置き換えない', () => {
    expect(blockRanges(viewFor(DIAGRAM, { cursorLine: 2, focus: true }))).toEqual([])
  })

  it('フォーカスがない場合はカーソル行でも置き換える', () => {
    const view = viewFor(DIAGRAM, { cursorLine: 2 })
    view.dispatch({ effects: setEditorFocusEffect.of(false) })

    expect(blockRanges(view)).toEqual([[0, DIAGRAM.length]])
  })
})

describe('MermaidWidget', () => {
  it('描画した SVG を埋め込み、保存メニューに SVG 文字列を渡す', () => {
    const attachSaveSvgMenu = vi.fn(() => () => {})
    const view = createDecorationView(`text\n\n${DIAGRAM}`, [
      markdown(),
      editorFocusField,
      mermaidPlugin,
      editorHost.of({ attachSaveSvgMenu }),
    ])

    const block = view.contentDOM.querySelector('.cm-mermaid-block')!
    expect(block.querySelector('svg')).not.toBeNull()
    expect(block).not.toHaveClass('cm-mermaid-error')
    expect(attachSaveSvgMenu).toHaveBeenCalledTimes(1)
    const [dom, getSvg] = attachSaveSvgMenu.mock.calls[0] as unknown as [HTMLElement, () => string]
    expect(dom).toBe(block)
    expect(getSvg()).toMatch(/^<svg/)
  })

  it('描画に失敗したらエラー表示でコードをそのまま出し、保存メニューは付けない', () => {
    const attachSaveSvgMenu = vi.fn(() => () => {})
    const view = createDecorationView('text\n\n```mermaid\nnot a diagram\n```', [
      markdown(),
      editorFocusField,
      mermaidPlugin,
      editorHost.of({ attachSaveSvgMenu }),
    ])

    const block = view.contentDOM.querySelector('.cm-mermaid-block')!
    expect(block).toHaveClass('cm-mermaid-error')
    expect(block.querySelector('svg')).toBeNull()
    expect(block.textContent).toBe('not a diagram')
    expect(attachSaveSvgMenu).not.toHaveBeenCalled()
  })
})
