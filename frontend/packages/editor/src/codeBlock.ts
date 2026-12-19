import type { EditorState, Line } from '@codemirror/state'

import { codeBlockAt } from '@akiym/mde-markdown'
import { syntaxTree } from '@codemirror/language'

import { getLineIndent } from './listSyntax.ts'

// リスト項目の中のフェンスは、行頭のインデントがノードの範囲の外にある
export const isCodeBlockLine = (state: EditorState, line: Line): boolean =>
  codeBlockAt(syntaxTree(state), line.from + getLineIndent(line.text)) !== null
