import { markdownLanguage } from '@akiym/mde-markdown'
import { EditorState } from '@codemirror/state'
import { describe, it, expect } from 'vitest'

import { computeEditorStatus } from './status.ts'

describe('computeEditorStatus', () => {
  it('行数とUTF-8のバイト数を数える', () => {
    const status = computeEditorStatus(EditorState.create({ doc: 'one\nあい' }))

    expect(status.totalLines).toBe(2)
    expect(status.totalBytes).toBe(10)
  })

  it('カーソル位置を1始まりの行と桁で返す', () => {
    const state = EditorState.create({ doc: 'one\ntwo', selection: { anchor: 6 } })

    const status = computeEditorStatus(state)

    expect(status.line).toBe(2)
    expect(status.column).toBe(3)
  })

  it('チェックボックスを集計する', () => {
    const status = computeEditorStatus(
      EditorState.create({
        doc: '- [ ] todo\n- [x] done\n- [!] warn\n- [?] ask',
        extensions: [markdownLanguage()],
      }),
    )

    expect(status.checkboxTotal).toBe(4)
    expect(status.checkboxChecked).toBe(1)
    expect(status.checkboxTodo).toBe(1)
    expect(status.checkboxWarning).toBe(1)
  })

  it('コードブロックの中のチェックボックスは数えない', () => {
    const status = computeEditorStatus(
      EditorState.create({
        doc: '```\n- [x] code\n```\n- [ ] real',
        extensions: [markdownLanguage()],
      }),
    )

    expect(status.checkboxTotal).toBe(1)
    expect(status.checkboxChecked).toBe(0)
  })

  it('空の文書は1行0バイト', () => {
    const status = computeEditorStatus(EditorState.create({}))

    expect(status).toMatchObject({
      line: 1,
      column: 1,
      totalLines: 1,
      totalBytes: 0,
      checkboxTotal: 0,
    })
  })
})
