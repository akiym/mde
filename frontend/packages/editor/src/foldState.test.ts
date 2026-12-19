import { markdownLanguage } from '@akiym/mde-markdown'
import { codeFolding, foldEffect } from '@codemirror/language'
import { EditorState } from '@codemirror/state'
import { describe, expect, it } from 'vitest'

import { foldStateEffects, getFoldState, type FoldState } from './foldState.ts'
import { listFoldService } from './listFolding.ts'

const DOC = ['# A', '- a1', '  - a2', '    - a3', '# B', '- b1', '  - b2'].join('\n')

function create(doc: string): EditorState {
  return EditorState.create({
    doc,
    extensions: [markdownLanguage(), codeFolding(), listFoldService],
  })
}

function apply(state: EditorState, folds: FoldState): EditorState {
  return state.update({ effects: foldStateEffects(state, folds) }).state
}

function foldLines(state: EditorState, lines: number[]): EditorState {
  const effects = lines.map((n) => {
    const probe = foldStateEffects(state, [{ line: n, text: state.doc.line(n).text }])
    return probe[0]
  })
  return state.update({ effects }).state
}

describe('getFoldState / foldStateEffects', () => {
  it('畳んだ行を行番号と文字列で返す', () => {
    const state = create(DOC)
    const a1 = state.doc.line(2)
    const b = state.doc.line(5)
    const folded = state.update({
      effects: [
        foldEffect.of({ from: a1.from + 2, to: state.doc.line(4).to }),
        foldEffect.of({ from: b.from, to: state.doc.line(7).to }),
      ],
    }).state
    expect(getFoldState(folded)).toEqual([
      { line: 2, text: '- a1' },
      { line: 5, text: '# B' },
    ])
  })

  it('畳みが無ければ空', () => {
    expect(getFoldState(create(DOC))).toEqual([])
  })

  it('往復で同じ畳みに戻る', () => {
    const folded = foldLines(create(DOC), [2, 5])
    const before = getFoldState(folded)
    expect(before).toHaveLength(2)
    expect(getFoldState(apply(create(DOC), before))).toEqual(before)
  })

  it('上に行が足されても文字列から追従する', () => {
    const state = apply(create('intro\n\n' + DOC), [{ line: 2, text: '- a1' }])
    expect(getFoldState(state)).toEqual([{ line: 4, text: '- a1' }])
  })

  it('同じ文字列の行が複数あるとき最も近い行を選ぶ', () => {
    const state = apply(create('- x\n  - c\n\n- y\n  - c\n\n- x\n  - c'), [
      { line: 6, text: '- x' },
    ])
    expect(getFoldState(state)).toEqual([{ line: 7, text: '- x' }])
  })

  it('同じ距離なら前の行', () => {
    const state = apply(create('p\n- x\n  - c\n\nq\n- x\n  - c'), [{ line: 4, text: '- x' }])
    expect(getFoldState(state)).toEqual([{ line: 2, text: '- x' }])
  })

  it('行が無くなったら捨てる', () => {
    expect(foldStateEffects(create(DOC), [{ line: 2, text: '- 無い行' }])).toHaveLength(0)
  })

  it('畳めなくなった行は捨てる', () => {
    expect(foldStateEffects(create('- a1'), [{ line: 1, text: '- a1' }])).toHaveLength(0)
  })

  it('すでに畳まれている行には effect を作らない', () => {
    const folded = foldLines(create(DOC), [2])
    expect(foldStateEffects(folded, [{ line: 2, text: '- a1' }])).toHaveLength(0)
  })

  it('入れ子の畳みが両方戻る', () => {
    const folds = [
      { line: 2, text: '- a1' },
      { line: 3, text: '  - a2' },
    ]
    expect(getFoldState(apply(create(DOC), folds))).toEqual(folds)
  })

  it('並んでいない・重複した入力でも例外にならない', () => {
    const folds = [
      { line: 5, text: '# B' },
      { line: 2, text: '- a1' },
      { line: 2, text: '- a1' },
    ]
    const state = create(DOC)
    const effects = foldStateEffects(state, folds)
    const froms = effects.map((e) => e.value.from)
    expect(froms).toEqual(froms.toSorted((a, b) => a - b))
    expect(effects).toHaveLength(2)
    expect(getFoldState(apply(state, folds))).toEqual([
      { line: 2, text: '- a1' },
      { line: 5, text: '# B' },
    ])
  })

  it('範囲外の行番号で落ちない', () => {
    const state = create(DOC)
    for (const line of [0, -3, 999]) {
      expect(getFoldState(apply(state, [{ line, text: '- a1' }]))).toEqual([
        { line: 2, text: '- a1' },
      ])
      expect(foldStateEffects(state, [{ line, text: '- 無い行' }])).toHaveLength(0)
    }
  })

  it('空の文書・1 行の文書', () => {
    const folds = [
      { line: 1, text: '' },
      { line: 1, text: '# A' },
      { line: 2, text: '- a1' },
    ]
    expect(foldStateEffects(create(''), folds)).toHaveLength(0)
    expect(foldStateEffects(create('# A'), folds)).toHaveLength(0)
  })
})
