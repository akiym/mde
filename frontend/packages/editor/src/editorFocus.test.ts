import { EditorState } from '@codemirror/state'
import { describe, it, expect, afterEach } from 'vitest'

import { editorFocusField, editorFocusTracker, setEditorFocusEffect } from './editorFocus.ts'
import { createDecorationView, destroyDecorationViews } from './test/decorations.ts'

afterEach(() => {
  destroyDecorationViews()
})

describe('editorFocusField', () => {
  it('初期状態はフォーカスありとして扱う', () => {
    const state = EditorState.create({ extensions: [editorFocusField] })

    expect(state.field(editorFocusField)).toBe(true)
  })

  it('effectでフォーカス状態を更新する', () => {
    const state = EditorState.create({ extensions: [editorFocusField] })

    const blurred = state.update({ effects: setEditorFocusEffect.of(false) }).state
    expect(blurred.field(editorFocusField)).toBe(false)

    const focused = blurred.update({ effects: setEditorFocusEffect.of(true) }).state
    expect(focused.field(editorFocusField)).toBe(true)
  })

  it('effectのない変更では状態を保持する', () => {
    const state = EditorState.create({ doc: 'a', extensions: [editorFocusField] }).update({
      effects: setEditorFocusEffect.of(false),
    }).state

    const next = state.update({ changes: { from: 0, insert: 'b' } }).state

    expect(next.field(editorFocusField)).toBe(false)
  })
})

describe('editorFocusTracker', () => {
  it('フォーカスの変化をフィールドに反映する', async () => {
    const view = createDecorationView('text', [editorFocusField, editorFocusTracker])
    view.dispatch({ effects: setEditorFocusEffect.of(false) })
    expect(view.state.field(editorFocusField)).toBe(false)

    view.focus()
    // CodeMirror notices the focus change on its next update cycle, not from
    // the DOM event alone, so give it a transaction and a tick to settle.
    view.dispatch({})
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(view.state.field(editorFocusField)).toBe(true)
  })
})
