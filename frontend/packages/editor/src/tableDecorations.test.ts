import { markdown } from '@codemirror/lang-markdown'
import { EditorState } from '@codemirror/state'
import { describe, it, expect } from 'vitest'

import { editorFocusField, setEditorFocusEffect } from './editorFocus.ts'
import { tableField, tablePlugin } from './plugins.ts'
import { decorationInfos, widgetRanges } from './test/decorations.ts'

const TABLE = '| a | b |\n|---|---|\n| 1 | 2 |'

function stateFor(doc: string, cursor?: number): EditorState {
  return EditorState.create({
    doc,
    extensions: [markdown(), editorFocusField, tablePlugin],
    selection: cursor === undefined ? undefined : { anchor: cursor },
  })
}

function tableRanges(state: EditorState) {
  return widgetRanges(decorationInfos(state.field(tableField)))
}

describe('tableField', () => {
  it('ヘッダと区切り行を持つ表をウィジェットに置き換える', () => {
    const doc = `text\n\n${TABLE}`

    expect(tableRanges(stateFor(doc))).toEqual([[6, doc.length]])
  })

  it('区切り行がない場合は置き換えない', () => {
    expect(tableRanges(stateFor('text\n\n| a | b |\n| 1 | 2 |'))).toEqual([])
  })

  it('1行しかない場合は置き換えない', () => {
    expect(tableRanges(stateFor('text\n\n| a | b |'))).toEqual([])
  })

  it('表の前後のテキストは範囲に含めない', () => {
    const doc = `text\n\n${TABLE}\n\ntext`

    expect(tableRanges(stateFor(doc))).toEqual([[6, 6 + TABLE.length]])
  })

  it('カーソルが表の中にある場合は置き換えない', () => {
    expect(tableRanges(stateFor(TABLE, 0))).toEqual([])
  })

  it('カーソルが表の外にあれば置き換える', () => {
    const doc = `text\n\n${TABLE}`

    expect(tableRanges(stateFor(doc, 0))).toEqual([[6, doc.length]])
  })

  it('フォーカスがない場合はカーソルが表の中でも置き換える', () => {
    const state = stateFor(TABLE, 0).update({
      effects: setEditorFocusEffect.of(false),
    }).state

    expect(tableRanges(state)).toEqual([[0, TABLE.length]])
  })

  it('コードフェンス内の表は置き換えない', () => {
    expect(tableRanges(stateFor(`text\n\n\`\`\`\n${TABLE}\n\`\`\``))).toEqual([])
  })

  it('表の途中にコードフェンスが始まる場合は置き換えない', () => {
    expect(tableRanges(stateFor(`${TABLE}\n\`\`\`\n| x |\n\`\`\``))).toEqual([])
  })

  it('連続する2つの表をそれぞれ置き換える', () => {
    const doc = `text\n\n${TABLE}\n\n${TABLE}`

    expect(tableRanges(stateFor(doc))).toEqual([
      [6, 6 + TABLE.length],
      [8 + TABLE.length, doc.length],
    ])
  })
})
