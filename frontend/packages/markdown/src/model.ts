import type { EditorState, Text } from '@codemirror/state'
import type { Tree } from '@lezer/common'

import type { VNode } from './h.ts'

/** 主選択が掛かる行番号の範囲。フォーカスが無いときはどの行にも掛からない値になる */
export interface CursorLines {
  readonly from: number
  readonly to: number
}

export const NO_CURSOR: CursorLines = { from: -1, to: -1 }

export function cursorLines(state: EditorState, hasFocus: boolean): CursorLines {
  if (!hasFocus) return NO_CURSOR
  const { from, to } = state.selection.main
  return { from: state.doc.lineAt(from).number, to: state.doc.lineAt(to).number }
}

export function cursorOnLine(cursor: CursorLines, lineNumber: number): boolean {
  return lineNumber >= cursor.from && lineNumber <= cursor.to
}

export function cursorOverlaps(cursor: CursorLines, startLine: number, endLine: number): boolean {
  return cursor.from <= endLine && cursor.to >= startLine
}

export interface RenderContext {
  doc: Text
  tree: Tree
  cursor: CursorLines
  dark: boolean
  /** 相対パスの画像の基準になるファイル。無ければ null */
  basePath: string | null
  /** 画像の絶対パスを <img src> / href に使える URL にする */
  imageUrl: (absolutePath: string) => string
}

export interface Widget {
  /** 同一性。editor 側の eq になる */
  readonly key: string
  render(): VNode
  /** editor でのイベントの扱い。省略は true(CodeMirror に渡さない) */
  ignoreEvent?(event: Event): boolean
}

export type Deco =
  | { kind: 'line'; line: number; class: string; attrs?: Record<string, string> }
  | {
      kind: 'mark'
      from: number
      to: number
      class: string
      href?: string
      attrs?: Record<string, string>
    }
  | { kind: 'replace'; from: number; to: number; widget?: Widget }
  | { kind: 'widget'; pos: number; side: -1 | 0 | 1; widget: Widget }

export type DecorationSource = (ctx: RenderContext) => Deco[]
