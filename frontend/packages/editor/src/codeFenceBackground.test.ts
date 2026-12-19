import { markdown } from '@codemirror/lang-markdown'
import { describe, it, expect, afterEach } from 'vitest'

import { codeFenceBackgroundPlugin } from './plugins.ts'
import {
  createDecorationView,
  destroyDecorationViews,
  pluginDecorations,
  rangesWithClass,
} from './test/decorations.ts'

function decorationsFor(doc: string) {
  const view = createDecorationView(doc, [markdown(), codeFenceBackgroundPlugin])
  return pluginDecorations(view, codeFenceBackgroundPlugin)
}

afterEach(() => {
  destroyDecorationViews()
})

describe('codeFenceBackgroundPlugin', () => {
  it('フェンスの内側の行だけに背景を付ける', () => {
    const infos = decorationsFor('```\na\nb\n```')

    expect(rangesWithClass(infos, 'cm-code-fence-line')).toEqual([
      [4, 4],
      [6, 6],
    ])
  })

  it('閉じていないフェンスは最後の行まで中身として背景を付ける', () => {
    // 入力中のフェンスはまだ閉じていない。最後の行は閉じのフェンスではない
    expect(rangesWithClass(decorationsFor('```\na\nb'), 'cm-code-fence-line')).toEqual([
      [4, 4],
      [6, 6],
    ])
    // リスト項目や引用が終わって閉じないまま終わるフェンス
    expect(rangesWithClass(decorationsFor('- a\n  ```\n  b\nc'), 'cm-code-fence-line')).toEqual([
      [10, 10],
    ])
    expect(rangesWithClass(decorationsFor('> ```\n> b\n\nc'), 'cm-code-fence-line')).toEqual([
      [6, 6],
    ])
  })

  it('中身が空のフェンスには背景を付けない', () => {
    expect(decorationsFor('```\n```')).toEqual([])
  })

  it('インデントされたコードブロックは全行に背景を付ける', () => {
    const infos = decorationsFor('text\n\n    a\n    b\n')

    expect(rangesWithClass(infos, 'cm-code-fence-line')).toEqual([
      [6, 6],
      [12, 12],
    ])
  })

  it('複数のフェンスをすべて装飾する', () => {
    const infos = decorationsFor('```\na\n```\n\n```\nb\n```')

    expect(rangesWithClass(infos, 'cm-code-fence-line')).toEqual([
      [4, 4],
      [15, 15],
    ])
  })

  it('コードブロックがない場合は装飾しない', () => {
    expect(decorationsFor('# heading\n\ntext')).toEqual([])
  })
})
