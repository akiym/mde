import { markdownLanguage } from '@akiym/mde-markdown'
import { describe, it, expect, afterEach } from 'vitest'

import { inlineMarkPlugin } from './plugins.ts'
import {
  createDecorationView,
  destroyDecorationViews,
  hiddenRanges,
  pluginDecorations,
  rangesWithClass,
} from './test/decorations.ts'

function decorationsFor(doc: string, options: Parameters<typeof createDecorationView>[2] = {}) {
  const view = createDecorationView(doc, [markdownLanguage(), inlineMarkPlugin], options)
  return pluginDecorations(view, inlineMarkPlugin)
}

afterEach(() => {
  destroyDecorationViews()
})

describe('inlineMarkPlugin', () => {
  it('強調の**を隠す', () => {
    expect(hiddenRanges(decorationsFor('**bold**'))).toEqual([
      [0, 2],
      [6, 8],
    ])
  })

  it('斜体の*を隠す', () => {
    expect(hiddenRanges(decorationsFor('*em*'))).toEqual([
      [0, 1],
      [3, 4],
    ])
  })

  it('打ち消し線の~~を隠す', () => {
    expect(hiddenRanges(decorationsFor('~~gone~~'))).toEqual([
      [0, 2],
      [6, 8],
    ])
  })

  it('ハイライトの==を隠す', () => {
    expect(hiddenRanges(decorationsFor('a ==mark== b'))).toEqual([
      [2, 4],
      [8, 10],
    ])
  })

  it('ハイライトと強調が入れ子でも両方の記号を隠す', () => {
    expect(hiddenRanges(decorationsFor('==**a**=='))).toEqual([
      [0, 2],
      [2, 4],
      [5, 7],
      [7, 9],
    ])
  })

  it('閉じていない==は隠さない', () => {
    expect(decorationsFor('==a')).toEqual([])
  })

  it('インラインコードのバッククォートを隠して中身にクラスを付ける', () => {
    const infos = decorationsFor('`code`')

    expect(hiddenRanges(infos)).toEqual([
      [0, 1],
      [5, 6],
    ])
    expect(rangesWithClass(infos, 'cm-inline-code')).toEqual([[1, 5]])
  })

  it('フォーカスがある場合はカーソル行のマークを隠さない', () => {
    const infos = decorationsFor('**a**\n**b**', { cursorLine: 1, focus: true })

    expect(hiddenRanges(infos)).toEqual([
      [6, 8],
      [9, 11],
    ])
  })

  it('カーソル行ではインラインコードの中身に生テキスト用のクラスも付ける', () => {
    const infos = decorationsFor('`code`', { cursorLine: 1, focus: true })

    expect(hiddenRanges(infos)).toEqual([])
    expect(rangesWithClass(infos, 'cm-inline-code cm-inline-code-raw')).toEqual([[1, 5]])
  })

  it('フォーカスがない場合はカーソル行でも隠す', () => {
    const infos = decorationsFor('**a**', { cursorLine: 1 })

    expect(hiddenRanges(infos)).toEqual([
      [0, 2],
      [3, 5],
    ])
  })

  it('コードフェンス内のマークは隠さない', () => {
    expect(decorationsFor('```\n**bold**\n```')).toEqual([])
  })

  it('マークがない場合は装飾しない', () => {
    expect(decorationsFor('plain text')).toEqual([])
  })
})
