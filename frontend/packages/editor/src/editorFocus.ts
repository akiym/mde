import { StateEffect, StateField } from '@codemirror/state'
import { EditorView } from '@codemirror/view'

export const setEditorFocusEffect = StateEffect.define<boolean>()

export const editorFocusField = StateField.define<boolean>({
  create: () => true,
  update(value, tr) {
    for (const e of tr.effects) {
      if (e.is(setEditorFocusEffect)) return e.value
    }
    return value
  },
})

export const editorFocusTracker = EditorView.updateListener.of((update) => {
  if (update.focusChanged) {
    update.view.dispatch({
      effects: setEditorFocusEffect.of(update.view.hasFocus),
    })
  }
})
