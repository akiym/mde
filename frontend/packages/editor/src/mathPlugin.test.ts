import { markdown } from '@codemirror/lang-markdown'
import { EditorView } from '@codemirror/view'
import { describe, it, expect, afterEach } from 'vitest'

import { editorFocusField, setEditorFocusEffect } from './editorFocus.ts'
import { mathBlockField, mathInlinePlugin, mathPlugin } from './plugins.ts'
import {
  createDecorationView,
  decorationInfos,
  destroyDecorationViews,
  pluginDecorations,
  widgetRanges,
} from './test/decorations.ts'

function viewFor(doc: string, options: Parameters<typeof createDecorationView>[2] = {}) {
  return createDecorationView(doc, [markdown(), editorFocusField, mathPlugin], options)
}

function blockRanges(view: EditorView) {
  return widgetRanges(decorationInfos(view.state.field(mathBlockField)))
}

function inlineRanges(view: EditorView) {
  return widgetRanges(pluginDecorations(view, mathInlinePlugin))
}

afterEach(() => {
  destroyDecorationViews()
})

describe('ブロック数式', () => {
  it('$$で囲まれた式をウィジェットに置き換える', () => {
    expect(blockRanges(viewFor('text\n\n$$x^2$$'))).toEqual([[6, 13]])
  })

  it('複数行にまたがる式も置き換える', () => {
    expect(blockRanges(viewFor('text\n\n$$\nx^2\n$$'))).toEqual([[6, 15]])
  })

  it('カーソルが式の中にある場合は置き換えない', () => {
    expect(blockRanges(viewFor('text\n\n$$x^2$$', { cursorLine: 3 }))).toEqual([])
  })

  it('カーソルが別の行にあれば置き換える', () => {
    expect(blockRanges(viewFor('text\n\n$$x^2$$', { cursorLine: 1 }))).toEqual([[6, 13]])
  })

  it('フォーカスがない場合はカーソル行でも置き換える', () => {
    const view = viewFor('$$x^2$$', { cursorLine: 1 })
    view.dispatch({ effects: setEditorFocusEffect.of(false) })

    expect(blockRanges(view)).toEqual([[0, 7]])
  })

  it('コードフェンス内の式は置き換えない', () => {
    expect(blockRanges(viewFor('```\n$$x^2$$\n```'))).toEqual([])
  })
})

describe('インライン数式', () => {
  it('$で囲まれた式をウィジェットに置き換える', () => {
    expect(inlineRanges(viewFor('text $x^2$ text'))).toEqual([[5, 10]])
  })

  it('ブロック数式の内側の$は置き換えない', () => {
    expect(inlineRanges(viewFor('$$a $b$ c$$'))).toEqual([])
  })

  it('インラインコードの中の$は置き換えない', () => {
    expect(inlineRanges(viewFor('text `$x^2$` text'))).toEqual([])
  })

  it('コードフェンス内の$は置き換えない', () => {
    expect(inlineRanges(viewFor('```\n$x^2$\n```'))).toEqual([])
  })

  it('フォーカスがある場合はカーソル行の$を置き換えない', () => {
    const view = viewFor('$a$\n$b$', { cursorLine: 1, focus: true })

    expect(inlineRanges(view)).toEqual([[4, 7]])
  })

  it('フォーカスがない場合はカーソル行でも置き換える', () => {
    expect(inlineRanges(viewFor('$a$', { cursorLine: 1 }))).toEqual([[0, 3]])
  })

  it('$の直後に空白がある場合は式として扱わない', () => {
    expect(inlineRanges(viewFor('costs $ 5 and $ 10'))).toEqual([])
  })
})
