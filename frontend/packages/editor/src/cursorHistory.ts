import type { ChangeDesc } from '@codemirror/state'

import { MapMode, StateEffect, StateField } from '@codemirror/state'
import { EditorView } from '@codemirror/view'

const MAX_HISTORY = 50

type CursorHistory = {
  backStack: number[]
  forwardStack: number[]
}

const navigateEffect = StateEffect.define<'back' | 'forward'>()

const pushPos = (stack: number[], pos: number): number[] =>
  stack[stack.length - 1] === pos ? stack : [...stack, pos].slice(-MAX_HISTORY)

/**
 * Remap stored positions across a document change. Positions whose surrounding
 * text was deleted are dropped instead of being clamped to some unrelated
 * location, and adjacent duplicates produced by the remap are collapsed.
 */
const mapPositions = (stack: number[], changes: ChangeDesc): number[] => {
  if (stack.length === 0) return stack
  const mapped: number[] = []
  let changed = false
  for (const pos of stack) {
    const next = changes.mapPos(pos, -1, MapMode.TrackDel)
    if (next === null || mapped[mapped.length - 1] === next) {
      changed = true
      continue
    }
    if (next !== pos) changed = true
    mapped.push(next)
  }
  return changed ? mapped : stack
}

/**
 * Find the newest entry that is not the position the cursor already sits on.
 * Entries equal to the current position are discarded rather than consumed as
 * a no-op navigation.
 */
const resolveTarget = (
  stack: number[],
  head: number,
): { target: number; rest: number[] } | null => {
  let i = stack.length - 1
  while (i >= 0 && stack[i] === head) i--
  if (i < 0) return null
  return { target: stack[i], rest: stack.slice(0, i) }
}

export const cursorHistoryField = StateField.define<CursorHistory>({
  create: () => ({ backStack: [], forwardStack: [] }),
  update(history, tr) {
    let { backStack, forwardStack } = history

    for (const e of tr.effects) {
      if (!e.is(navigateEffect)) continue
      const head = tr.startState.selection.main.head
      if (e.value === 'back') {
        const resolved = resolveTarget(backStack, head)
        if (!resolved) continue
        backStack = resolved.rest
        forwardStack = pushPos(forwardStack, head)
      } else {
        const resolved = resolveTarget(forwardStack, head)
        if (!resolved) continue
        forwardStack = resolved.rest
        backStack = pushPos(backStack, head)
      }
    }

    // Record where the cursor came from when a pointer gesture moves it to a
    // different line. Reading the transaction rather than raw DOM events means
    // the before/after selections are always the committed ones, so clicks
    // inside an existing selection and drags released outside the editor are
    // handled correctly. A drag keeps its anchor fixed while the head moves, so
    // only the first transaction of a gesture is recorded.
    if (tr.isUserEvent('select.pointer')) {
      const before = tr.startState.selection.main
      const after = tr.state.selection.main
      if (
        before.anchor !== after.anchor &&
        tr.startState.doc.lineAt(before.head).number !== tr.state.doc.lineAt(after.head).number
      ) {
        backStack = pushPos(backStack, before.head)
        forwardStack = []
      }
    }

    if (tr.docChanged) {
      backStack = mapPositions(backStack, tr.changes)
      forwardStack = mapPositions(forwardStack, tr.changes)
    }

    return backStack === history.backStack && forwardStack === history.forwardStack
      ? history
      : { backStack, forwardStack }
  },
})

const navigate =
  (direction: 'back' | 'forward') =>
  (view: EditorView): boolean => {
    const history = view.state.field(cursorHistoryField)
    const stack = direction === 'back' ? history.backStack : history.forwardStack
    const resolved = resolveTarget(stack, view.state.selection.main.head)
    // Report the key as unhandled so it falls through to the lower-precedence
    // bindings (defaultKeymap binds Mod-[ / Mod-] to indentLess / indentMore).
    if (!resolved || resolved.target > view.state.doc.length) return false

    view.dispatch({
      effects: navigateEffect.of(direction),
      selection: { anchor: resolved.target },
      scrollIntoView: true,
    })
    return true
  }

export const navigateBack = navigate('back')
export const navigateForward = navigate('forward')
