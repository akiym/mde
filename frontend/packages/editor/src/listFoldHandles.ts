import { matchCheckbox, matchListMarker } from '@akiym/mde-markdown'
import { foldEffect, foldedRanges, syntaxTree, unfoldEffect } from '@codemirror/language'
import { type EditorState, type Range } from '@codemirror/state'
import {
  Decoration,
  type DecorationSet,
  EditorView,
  type KeyBinding,
  ViewPlugin,
  type ViewUpdate,
} from '@codemirror/view'

import { type FoldRange, foldStartingAt, isFoldedAt, isListFold, listFoldAt } from './foldRange.ts'
import { foldAllEffects, unfoldAllEffects } from './listFolding.ts'

/** リスト項目を開閉する。deep なら子孫もまとめて同じ向きにする */
function toggleListFold(view: EditorView, lineNumber: number, deep = false): boolean {
  const { state } = view
  const fold = listFoldAt(state, lineNumber)
  if (!fold) return false
  const { range } = fold
  const item = { type: 'list' as const, indent: fold.marker.indent }

  const current = foldStartingAt(state, range.from)
  if (current) {
    view.dispatch({
      effects: deep ? unfoldAllEffects(state, lineNumber, item) : unfoldEffect.of(current),
    })
    return true
  }

  const { head } = state.selection.main
  view.dispatch({
    effects: deep ? foldAllEffects(state, lineNumber, item) : foldEffect.of(range),
    // 隠れる子の中にカーソルを残さない
    selection: head > range.from && head <= range.to ? { anchor: range.from } : undefined,
  })
  return true
}

const handleMark = Decoration.mark({ class: 'cm-list-handle' })
const parentLine = Decoration.line({ class: 'cm-list-parent' })
const foldedParentLine = Decoration.line({ class: 'cm-list-parent cm-list-folded' })

const HANDLE_SELECTOR = '.cm-list-handle, .cm-list-parent .cm-bullet-marker'

function buildListHandles(view: EditorView): DecorationSet {
  const { state } = view
  const ranges: Range<Decoration>[] = []
  let lastLine = 0
  for (const visible of view.visibleRanges) {
    const first = Math.max(state.doc.lineAt(visible.from).number, lastLine + 1)
    lastLine = state.doc.lineAt(visible.to).number
    for (let n = first; n <= lastLine; n++) {
      const fold = listFoldAt(state, n)
      if (!fold) continue
      const { range, marker } = fold
      const line = state.doc.line(n)
      const from = line.from + marker.offset
      ranges.push(
        (isFoldedAt(state, range.from) ? foldedParentLine : parentLine).range(line.from),
        handleMark.range(from, from + marker.marker.length),
      )
    }
  }
  return Decoration.set(ranges, true)
}

/**
 * 子を持つリスト項目の記号を、開閉の取っ手にする。記号は widget(.cm-bullet-marker)のことも、
 * カーソルのある行では生の文字のこともある。mark は replace の widget を包めないので、
 * widget は行のクラスから、生の文字は mark から取っ手にする
 */
export const listFoldHandles = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet
    readonly onMouseDown: (e: MouseEvent) => void

    constructor(readonly view: EditorView) {
      this.decorations = buildListHandles(view)
      this.onMouseDown = (e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return
        if (!(e.target instanceof Element)) return
        const handle = e.target.closest(HANDLE_SELECTOR)
        if (!handle) return
        const line = view.state.doc.lineAt(view.posAtDOM(handle))
        if (!toggleListFold(view, line.number, e.altKey)) return
        e.preventDefault()
        e.stopPropagation()
      }
      // 記号の widget の中で起きたイベントは CodeMirror のハンドラに届かないので、capture で先に取る
      view.contentDOM.addEventListener('mousedown', this.onMouseDown, true)
    }

    update(update: ViewUpdate) {
      if (
        update.docChanged ||
        update.viewportChanged ||
        foldedRanges(update.startState) !== foldedRanges(update.state) ||
        syntaxTree(update.startState) !== syntaxTree(update.state)
      ) {
        this.decorations = buildListHandles(update.view)
      }
    }

    destroy() {
      this.view.contentDOM.removeEventListener('mousedown', this.onMouseDown, true)
    }
  },
  { decorations: (v) => v.decorations },
)

function listFoldAtCursor(state: EditorState): FoldRange | null {
  const { main } = state.selection
  if (!main.empty) return null
  const fold = foldStartingAt(state, main.head)
  return fold && isListFold(state, fold.from) ? fold : null
}

/** 畳んだ項目の行末で Enter: 隠れた子の後ろに次の項目を作る(そのまま改行すると子が新しい項目の下に付く) */
const insertSiblingAfterFold = (view: EditorView): boolean => {
  if (view.composing) return false
  const { state } = view
  const fold = listFoldAtCursor(state)
  if (!fold) return false
  const line = state.doc.lineAt(fold.from)
  const marker = matchListMarker(line.text)
  if (!marker) return false

  const ordered = /^(\d+)([.)])$/.exec(marker.marker)
  const nextMarker = ordered ? `${Number(ordered[1]) + 1}${ordered[2]}` : marker.marker
  const insert =
    state.lineBreak +
    line.text.slice(0, marker.offset) +
    nextMarker +
    ' ' +
    (matchCheckbox(line.text) ? '[ ] ' : '')
  view.dispatch({
    changes: { from: fold.to, insert },
    selection: { anchor: fold.to + insert.length },
    scrollIntoView: true,
    userEvent: 'input',
  })
  return true
}

/** 畳んだ項目の行末から前方へ消すと、隠れた子がまとめて消える。消さずに開いて見せる */
const unfoldInsteadOfDeleteForward = (view: EditorView): boolean => {
  const fold = listFoldAtCursor(view.state)
  if (!fold) return false
  view.dispatch({ effects: unfoldEffect.of(fold) })
  return true
}

/** 畳んだ項目の次の行頭から後方へ消すと、その行が隠れた最後の子につながる */
const unfoldInsteadOfDeleteBackward = (view: EditorView): boolean => {
  const { state } = view
  const { main } = state.selection
  if (!main.empty || main.head === 0) return false
  const effects: ReturnType<typeof unfoldEffect.of>[] = []
  foldedRanges(state).between(main.head - 1, main.head - 1, (from, to) => {
    if (to === main.head - 1 && isListFold(state, from)) effects.push(unfoldEffect.of({ from, to }))
  })
  if (effects.length === 0) return false
  view.dispatch({ effects })
  return true
}

/** 既定の Enter や Backspace より先に効かせる */
export const foldedListItemKeymap: KeyBinding[] = [
  { key: 'Enter', run: insertSiblingAfterFold },
  { key: 'Delete', run: unfoldInsteadOfDeleteForward },
  { key: 'Ctrl-d', run: unfoldInsteadOfDeleteForward },
  { key: 'Ctrl-k', run: unfoldInsteadOfDeleteForward },
  { key: 'Mod-Delete', run: unfoldInsteadOfDeleteForward },
  { key: 'Backspace', run: unfoldInsteadOfDeleteBackward },
  { key: 'Ctrl-h', run: unfoldInsteadOfDeleteBackward },
]
