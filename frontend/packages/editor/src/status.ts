import type { EditorState } from '@codemirror/state'

import { countCheckboxes } from '@akiym/mde-markdown'
import { syntaxTree } from '@codemirror/language'

export interface EditorStatus {
  line: number
  column: number
  totalLines: number
  totalBytes: number
  checkboxTotal: number
  checkboxChecked: number
  checkboxTodo: number
  checkboxWarning: number
}

export function computeEditorStatus(state: EditorState): EditorStatus {
  const doc = state.doc
  const head = state.selection.main.head
  const line = doc.lineAt(head)
  const text = doc.toString()
  const { total, checked, todo, warning } = countCheckboxes(doc, syntaxTree(state))

  return {
    line: line.number,
    column: head - line.from + 1,
    totalLines: doc.lines,
    totalBytes: new TextEncoder().encode(text).length,
    checkboxTotal: total,
    checkboxChecked: checked,
    checkboxTodo: todo,
    checkboxWarning: warning,
  }
}
