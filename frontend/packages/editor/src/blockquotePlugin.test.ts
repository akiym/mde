import { markdown } from '@codemirror/lang-markdown'
import { describe, it, expect, afterEach } from 'vitest'

import { blockquotePlugin } from './plugins.ts'
import {
  createDecorationView,
  destroyDecorationViews,
  pluginDecorations,
  widgetRanges,
} from './test/decorations.ts'

function decorationsFor(doc: string, options: Parameters<typeof createDecorationView>[2] = {}) {
  const view = createDecorationView(doc, [markdown(), blockquotePlugin], options)
  return pluginDecorations(view, blockquotePlugin)
}

afterEach(() => {
  destroyDecorationViews()
})

describe('blockquotePlugin', () => {
  it('引用記号と後続の空白をボーダーに置き換える', () => {
    expect(widgetRanges(decorationsFor('> quote'))).toEqual([[0, 2]])
  })

  it('複数行の引用それぞれを置き換える', () => {
    expect(widgetRanges(decorationsFor('> a\n> b'))).toEqual([
      [0, 2],
      [4, 6],
    ])
  })

  it('ネストした引用記号をそれぞれ置き換える', () => {
    expect(widgetRanges(decorationsFor('> > a'))).toEqual([
      [0, 2],
      [2, 4],
    ])
  })

  it('引用記号のない継続行にもボーダーを挿入する', () => {
    const ranges = widgetRanges(decorationsFor('> a\nb'))

    expect(ranges).toHaveLength(2)
    expect(ranges[1]).toEqual([4, 4])
  })

  it('フォーカスがある場合はカーソルのある引用ブロックを装飾しない', () => {
    const infos = decorationsFor('> a\n\n> b', { cursorLine: 1, focus: true })

    expect(widgetRanges(infos)).toEqual([[5, 7]])
  })

  it('フォーカスがない場合はカーソル行でも装飾する', () => {
    const infos = decorationsFor('> a', { cursorLine: 1 })

    expect(widgetRanges(infos)).toEqual([[0, 2]])
  })

  it('コードフェンス内の引用記号は装飾しない', () => {
    expect(decorationsFor('```\n> a\n```')).toEqual([])
  })

  it('引用がない場合は装飾しない', () => {
    expect(decorationsFor('plain text')).toEqual([])
  })
})
