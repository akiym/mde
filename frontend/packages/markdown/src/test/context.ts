import { Text } from '@codemirror/state'

import { NO_CURSOR, type CursorLines, type RenderContext } from '../model.ts'
import { parseMarkdown } from '../parser.ts'

export interface ContextOptions {
  /** 1 始まりの行番号。指定すると、その行にフォーカスのあるカーソルがあるものとして扱う */
  cursorLine?: number
  /** 選択の終わる行。省略は cursorLine と同じ */
  cursorTo?: number
  dark?: boolean
  basePath?: string | null
}

export function makeContext(source: string, options: ContextOptions = {}): RenderContext {
  const doc = Text.of(source.split('\n'))
  const cursor: CursorLines =
    options.cursorLine === undefined
      ? NO_CURSOR
      : { from: options.cursorLine, to: options.cursorTo ?? options.cursorLine }
  return {
    doc,
    tree: parseMarkdown(doc),
    cursor,
    dark: options.dark ?? false,
    basePath: options.basePath ?? null,
    imageUrl: (p) => p,
  }
}
