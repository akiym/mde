import { markdown } from '@codemirror/lang-markdown'
import { describe, it, expect, afterEach } from 'vitest'

import { headingPlugin } from './plugins.ts'
import {
  createDecorationView,
  destroyDecorationViews,
  hiddenRanges,
  pluginDecorations,
  rangesWithClass,
} from './test/decorations.ts'

function decorationsFor(doc: string, options: Parameters<typeof createDecorationView>[2] = {}) {
  const view = createDecorationView(doc, [markdown(), headingPlugin], options)
  return pluginDecorations(view, headingPlugin)
}

afterEach(() => {
  destroyDecorationViews()
})

describe('headingPlugin', () => {
  it('見出しレベルごとの行クラスを付ける', () => {
    expect(rangesWithClass(decorationsFor('# A'), 'cm-heading-1')).toEqual([[0, 0]])
    expect(rangesWithClass(decorationsFor('## A'), 'cm-heading-2')).toEqual([[0, 0]])
    expect(rangesWithClass(decorationsFor('### A'), 'cm-heading-3')).toEqual([[0, 0]])
  })

  it('レベル4以上には行クラスを付けない', () => {
    const infos = decorationsFor('#### A')

    expect(rangesWithClass(infos, 'cm-heading-4')).toEqual([])
    expect(infos.filter((i) => i.spec.class != null)).toEqual([])
  })

  it('#と後続の空白をまとめて隠す', () => {
    expect(hiddenRanges(decorationsFor('## A'))).toEqual([[0, 3]])
  })

  it('#の後ろに空白がない場合は#だけを隠す', () => {
    expect(hiddenRanges(decorationsFor('####'))).toEqual([[0, 4]])
  })

  it('フォーカスがある場合はカーソル行の見出しを装飾しない', () => {
    const infos = decorationsFor('# A\n# B', { cursorLine: 1, focus: true })

    expect(rangesWithClass(infos, 'cm-heading-1')).toEqual([[4, 4]])
    expect(hiddenRanges(infos)).toEqual([[4, 6]])
  })

  it('選択範囲に掛かる見出しはすべて装飾しない', () => {
    const view = createDecorationView('# A\n# B\n# C', [markdown(), headingPlugin], { focus: true })
    view.dispatch({ selection: { anchor: 0, head: 9 } })

    expect(pluginDecorations(view, headingPlugin)).toEqual([])
  })

  it('フォーカスがない場合はカーソル行でも装飾する', () => {
    const infos = decorationsFor('# A\n# B', { cursorLine: 1 })

    expect(rangesWithClass(infos, 'cm-heading-1')).toEqual([
      [0, 0],
      [4, 4],
    ])
  })

  it('コードフェンス内の見出しは装飾しない', () => {
    expect(decorationsFor('```\n# A\n```')).toEqual([])
  })

  it('見出しでない行は装飾しない', () => {
    expect(decorationsFor('plain text')).toEqual([])
  })
})
