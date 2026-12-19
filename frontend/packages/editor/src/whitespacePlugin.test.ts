import { describe, it, expect, afterEach } from 'vitest'

import { whitespacePlugin } from './plugins.ts'
import {
  createDecorationView,
  destroyDecorationViews,
  pluginDecorations,
  rangesWithClass,
} from './test/decorations.ts'

function decorationsFor(doc: string, options: Parameters<typeof createDecorationView>[2] = {}) {
  const view = createDecorationView(doc, [whitespacePlugin], options)
  return pluginDecorations(view, whitespacePlugin)
}

afterEach(() => {
  destroyDecorationViews()
})

describe('whitespacePlugin', () => {
  it('タブ文字に装飾を付ける', () => {
    const infos = decorationsFor('a\tb')

    expect(rangesWithClass(infos, 'cm-whitespace-tab')).toEqual([[1, 2]])
  })

  it('複数のタブそれぞれに装飾を付ける', () => {
    const infos = decorationsFor('\ta\t')

    expect(rangesWithClass(infos, 'cm-whitespace-tab')).toEqual([
      [0, 1],
      [2, 3],
    ])
  })

  it('行末の2個以上の連続スペースはMarkdown改行として装飾する', () => {
    const infos = decorationsFor('text  \nnext')

    expect(rangesWithClass(infos, 'cm-whitespace-markdown-break')).toEqual([
      [4, 5],
      [5, 6],
    ])
    expect(rangesWithClass(infos, 'cm-whitespace-trailing')).toEqual([])
  })

  it('行末の1個のスペースは通常の行末スペースとして装飾する', () => {
    const infos = decorationsFor('text \nnext')

    expect(rangesWithClass(infos, 'cm-whitespace-trailing')).toEqual([[4, 5]])
    expect(rangesWithClass(infos, 'cm-whitespace-markdown-break')).toEqual([])
  })

  it('行の途中のスペースは装飾しない', () => {
    const infos = decorationsFor('a  b')

    expect(rangesWithClass(infos, 'cm-whitespace-trailing')).toEqual([])
    expect(rangesWithClass(infos, 'cm-whitespace-markdown-break')).toEqual([])
  })

  it('フォーカスがある場合はカーソル行の行末スペースを装飾しない', () => {
    const infos = decorationsFor('text  \nnext  ', { cursorLine: 1, focus: true })

    expect(rangesWithClass(infos, 'cm-whitespace-markdown-break')).toEqual([
      [11, 12],
      [12, 13],
    ])
  })

  it('カーソル行以外の行末スペースは装飾する', () => {
    const infos = decorationsFor('text  \nnext  ', { cursorLine: 2, focus: true })

    expect(rangesWithClass(infos, 'cm-whitespace-markdown-break')).toEqual([
      [4, 5],
      [5, 6],
    ])
  })

  it('フォーカスがない場合はカーソル行でも装飾する', () => {
    const infos = decorationsFor('text  \nnext', { cursorLine: 1 })

    expect(rangesWithClass(infos, 'cm-whitespace-markdown-break')).toEqual([
      [4, 5],
      [5, 6],
    ])
  })

  it('カーソル行でもタブは装飾する', () => {
    const infos = decorationsFor('a\tb', { cursorLine: 1, focus: true })

    expect(rangesWithClass(infos, 'cm-whitespace-tab')).toEqual([[1, 2]])
  })
})
