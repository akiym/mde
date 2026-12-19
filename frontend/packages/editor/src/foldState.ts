import { foldEffect, foldedRanges } from '@codemirror/language'
import { type EditorState, type StateEffect } from '@codemirror/state'

import { calculateFoldRange, isFoldedAt } from './foldRange.ts'

export interface FoldedLine {
  /** 畳んだ行の 1 始まりの行番号 */
  line: number
  /** その行の文字列。復元時の照合に使う */
  text: string
}
export type FoldState = FoldedLine[]

/** 畳まれている行を行番号と本文で取り出す。入れ子で同じ行に複数の畳みがあっても 1 件にまとめる */
export function getFoldState(state: EditorState): FoldState {
  const lines = new Set<number>()
  foldedRanges(state).between(0, state.doc.length, (from) => {
    lines.add(state.doc.lineAt(from).number)
  })
  return [...lines].sort((a, b) => a - b).map((line) => ({ line, text: state.doc.line(line).text }))
}

/**
 * 保存した開閉状態を当てる foldEffect を作る(dispatch は呼び側)。
 * state に codeFolding() が入っていないと effect を dispatch しても何も起きない。
 * setext 見出しとコードブロックの判定は構文木に依るので、長い文書では先に ensureSyntaxTree を呼ぶこと。
 * 行は行番号と本文が両方一致するものに当て、番号がずれていれば同じ本文で最も近い行に当てる。
 */
export function foldStateEffects(
  state: EditorState,
  folds: FoldState,
): StateEffect<{ from: number; to: number }>[] {
  const { doc } = state
  let linesByText: Map<string, number[]> | undefined

  const resolve = ({ line, text }: FoldedLine): number | null => {
    if (line >= 1 && line <= doc.lines && doc.line(line).text === text) return line
    if (!linesByText) {
      linesByText = new Map()
      for (let i = 1; i <= doc.lines; i++) {
        const t = doc.line(i).text
        const numbers = linesByText.get(t)
        if (numbers) numbers.push(i)
        else linesByText.set(t, [i])
      }
    }
    let best: number | null = null
    for (const candidate of linesByText.get(text) ?? []) {
      // 昇順に走査するので、同じ距離なら先に見つけた前の行が残る
      if (best === null || Math.abs(candidate - line) < Math.abs(best - line)) best = candidate
    }
    return best
  }

  const resolved = new Set<number>()
  for (const fold of folds) {
    const line = resolve(fold)
    if (line !== null) resolved.add(line)
  }

  const effects: StateEffect<{ from: number; to: number }>[] = []
  for (const line of [...resolved].sort((a, b) => a - b)) {
    const range = calculateFoldRange(state, line)
    if (range && !isFoldedAt(state, range.from)) effects.push(foldEffect.of(range))
  }
  // 行番号の昇順と from の昇順は、見出しの節やリストの入れ子でも一致する
  return effects
}
