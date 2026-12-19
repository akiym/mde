import {
  foldCode,
  foldEffect,
  foldService,
  foldedRanges,
  unfoldCode,
  unfoldEffect,
} from '@codemirror/language'
import { EditorSelection, EditorState, Prec } from '@codemirror/state'
import { EditorView } from '@codemirror/view'

import {
  calculateFoldRange,
  findFoldableParent,
  findFoldTarget,
  type FoldableItem,
  type FoldRange,
  foldableItemAt,
  foldStartingAt,
  getChildrenEndLine,
  isListFold,
} from './foldRange.ts'

export const listFoldService = Prec.high(
  foldService.of((state, lineStart, _lineEnd) => {
    const doc = state.doc
    const line = doc.lineAt(lineStart)
    return calculateFoldRange(state, line.number)
  }),
)

export const atomicFoldRanges = EditorView.atomicRanges.of((view) => {
  return foldedRanges(view.state)
})

export const foldCursorFixer = EditorState.transactionFilter.of((tr) => {
  if (!tr.selection) return tr

  const folded = foldedRanges(tr.state)
  const selection = tr.selection.main

  let needsAdjustment = false
  // 畳んだリストの終端は親の行末と同じ場所に見えるが、そこで入力すると隠れた最後の子に入る。
  // カーソルを終端に置かせず、親の行末か次の行へ送る
  let insideListFold: FoldRange | null = null

  folded.between(0, tr.state.doc.length, (from, to) => {
    if (selection.head === from && selection.assoc >= 0) {
      needsAdjustment = true
    }
    if (
      !insideListFold &&
      selection.empty &&
      selection.head > from &&
      selection.head <= to &&
      isListFold(tr.state, from)
    ) {
      insideListFold = { from, to }
    }
  })

  if (insideListFold) {
    const { from, to } = insideListFold as FoldRange
    // 前から来たカーソルを行末へ戻すと、そこから先へ進めなくなる
    const movingForward =
      !tr.docChanged &&
      !tr.isUserEvent('select.pointer') &&
      tr.startState.selection.main.head <= from &&
      to < tr.state.doc.length
    const head = movingForward ? to + 1 : from
    return [tr, { selection: EditorSelection.create([EditorSelection.cursor(head, -1)]) }]
  }

  if (needsAdjustment) {
    // A bare SelectionRange is rebuilt with EditorSelection.single, which drops
    // assoc; wrap it in an EditorSelection so the -1 survives.
    return [tr, { selection: EditorSelection.create([EditorSelection.cursor(selection.head, -1)]) }]
  }

  return tr
})

export const foldBoundaryInputHandler = EditorView.inputHandler.of((view, from, _to, _text) => {
  const folded = foldedRanges(view.state)
  if (folded.size === 0) return false

  const unfoldEffects: ReturnType<typeof unfoldEffect.of>[] = []

  folded.between(0, view.state.doc.length, (foldFrom, foldTo) => {
    // 畳んだリストの親の行は普通に編集できる。行末で打っても開かない
    const start = isListFold(view.state, foldFrom) ? foldFrom + 1 : foldFrom - 1
    if (from >= start && from <= foldTo) {
      unfoldEffects.push(unfoldEffect.of({ from: foldFrom, to: foldTo }))
    }
  })

  if (unfoldEffects.length > 0) {
    view.dispatch({ effects: unfoldEffects })
  }

  return false
})

export const foldAtCursor = (view: EditorView): boolean => {
  if (foldCode(view)) return true

  const { state } = view
  const line = state.doc.lineAt(state.selection.main.head)
  const parent = findFoldableParent(state, line.number)

  if (parent) {
    const range = calculateFoldRange(state, parent.lineNumber)
    if (range) {
      view.dispatch({ effects: foldEffect.of(range) })
      return true
    }
  }

  return false
}

export const unfoldAtCursor = (view: EditorView): boolean => {
  if (unfoldCode(view)) return true

  const { state } = view
  const line = state.doc.lineAt(state.selection.main.head)
  const parent = findFoldableParent(state, line.number)

  if (parent) {
    const range = calculateFoldRange(state, parent.lineNumber)
    const folded = range && foldStartingAt(state, range.from)
    if (folded) {
      view.dispatch({ effects: unfoldEffect.of(folded) })
      return true
    }
  }

  return false
}

export function foldAllEffects(state: EditorState, lineNumber: number, item: FoldableItem) {
  const effects: ReturnType<typeof foldEffect.of>[] = []
  const endLine = getChildrenEndLine(state, lineNumber, item)

  for (let i = lineNumber; i <= endLine; i++) {
    const currentItem = foldableItemAt(state, state.doc.line(i))
    if (!currentItem || currentItem.type !== item.type) continue

    const range = calculateFoldRange(state, i)
    if (range) effects.push(foldEffect.of(range))
  }
  return effects
}

export function unfoldAllEffects(state: EditorState, lineNumber: number, item: FoldableItem) {
  const effects: ReturnType<typeof unfoldEffect.of>[] = []
  const endLine = getChildrenEndLine(state, lineNumber, item)
  foldedRanges(state).between(
    state.doc.line(lineNumber).from,
    state.doc.line(endLine).to,
    (from, to) => {
      effects.push(unfoldEffect.of({ from, to }))
    },
  )
  return effects
}

export const foldAllChildren = (view: EditorView): boolean => {
  const target = findFoldTarget(view.state)
  if (!target) return false
  const effects = foldAllEffects(view.state, target.lineNumber, target.item)
  if (effects.length === 0) return false
  view.dispatch({ effects })
  return true
}

export const unfoldAllChildren = (view: EditorView): boolean => {
  const target = findFoldTarget(view.state)
  if (!target) return false
  const effects = unfoldAllEffects(view.state, target.lineNumber, target.item)
  if (effects.length === 0) return false
  view.dispatch({ effects })
  return true
}

export const listFoldingKeymap = [
  { key: 'Mod--', run: foldAtCursor },
  { key: 'Mod-=', run: unfoldAtCursor },
  { key: 'Mod-Shift--', run: foldAllChildren },
  { key: 'Mod-Shift-=', run: unfoldAllChildren },
]
