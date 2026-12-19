import { EditorState } from '@codemirror/state'
import { describe, expect, it } from 'vitest'

import { cursorLines, cursorOnLine, cursorOverlaps } from './model.ts'

const doc = 'a\nb\nc\nd'

describe('cursorLines', () => {
  it('主選択の開始行と終了行を返す', () => {
    const state = EditorState.create({ doc, selection: { anchor: 2, head: 5 } })
    expect(cursorLines(state, true)).toEqual({ from: 2, to: 3 })
  })

  it('フォーカスが無ければどの行にも掛からない', () => {
    const state = EditorState.create({ doc, selection: { anchor: 2 } })
    const cursor = cursorLines(state, false)
    expect(cursorOnLine(cursor, 1)).toBe(false)
    expect(cursorOnLine(cursor, 2)).toBe(false)
    expect(cursorOverlaps(cursor, 1, 4)).toBe(false)
  })

  it('cursorOnLine は範囲内の行だけ真', () => {
    const cursor = { from: 2, to: 3 }
    expect(cursorOnLine(cursor, 1)).toBe(false)
    expect(cursorOnLine(cursor, 2)).toBe(true)
    expect(cursorOnLine(cursor, 3)).toBe(true)
    expect(cursorOnLine(cursor, 4)).toBe(false)
  })

  it('cursorOverlaps は一部でも重なれば真', () => {
    const cursor = { from: 2, to: 3 }
    expect(cursorOverlaps(cursor, 1, 1)).toBe(false)
    expect(cursorOverlaps(cursor, 1, 2)).toBe(true)
    expect(cursorOverlaps(cursor, 3, 5)).toBe(true)
    expect(cursorOverlaps(cursor, 1, 5)).toBe(true)
    expect(cursorOverlaps(cursor, 4, 5)).toBe(false)
  })
})
