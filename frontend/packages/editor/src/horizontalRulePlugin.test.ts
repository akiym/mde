import { markdown } from '@codemirror/lang-markdown'
import { describe, it, expect, afterEach } from 'vitest'

import { horizontalRulePlugin } from './plugins.ts'
import {
  createDecorationView,
  destroyDecorationViews,
  pluginDecorations,
  widgetRanges,
} from './test/decorations.ts'

function decorationsFor(doc: string, options: Parameters<typeof createDecorationView>[2] = {}) {
  const view = createDecorationView(doc, [markdown(), horizontalRulePlugin], options)
  return pluginDecorations(view, horizontalRulePlugin)
}

afterEach(() => {
  destroyDecorationViews()
})

describe('horizontalRulePlugin', () => {
  it('水平線の行をウィジェットで置き換える', () => {
    expect(widgetRanges(decorationsFor('text\n\n---\n\ntext'))).toEqual([[6, 9]])
  })

  it('***と___も水平線として扱う', () => {
    expect(widgetRanges(decorationsFor('text\n\n***\n\ntext'))).toEqual([[6, 9]])
    expect(widgetRanges(decorationsFor('text\n\n___\n\ntext'))).toEqual([[6, 9]])
  })

  it('複数の水平線をすべて置き換える', () => {
    expect(widgetRanges(decorationsFor('---\n\n---'))).toEqual([
      [0, 3],
      [5, 8],
    ])
  })

  it('フォーカスがある場合はカーソル行の水平線を置き換えない', () => {
    const infos = decorationsFor('---\n\n---', { cursorLine: 1, focus: true })

    expect(widgetRanges(infos)).toEqual([[5, 8]])
  })

  it('フォーカスがない場合はカーソル行でも置き換える', () => {
    const infos = decorationsFor('---\n\n---', { cursorLine: 1 })

    expect(widgetRanges(infos)).toEqual([
      [0, 3],
      [5, 8],
    ])
  })

  it('コードフェンス内の水平線は置き換えない', () => {
    expect(decorationsFor('```\n---\n```')).toEqual([])
  })

  it('水平線がない場合は装飾しない', () => {
    expect(decorationsFor('text')).toEqual([])
  })
})
