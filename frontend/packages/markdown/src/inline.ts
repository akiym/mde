import { Text } from '@codemirror/state'

import type { VChild } from './h.ts'
import type { DecorationSource, RenderContext } from './model.ts'

import { composeLines } from './compose.ts'
import { NO_CURSOR } from './model.ts'
import { parseInlineMarkdown } from './parser.ts'

/** 描画に要る RenderContext の一部。表のセルやリンクのテキストは文書の外で描くので ctx を直接持てない */
export interface InlineRenderOptions {
  dark: boolean
  basePath: string | null
  imageUrl: (absolutePath: string) => string
}

/** 1 行の文字列をインラインの Markdown として、本文と同じ装飾(sources)で描く */
export function renderInline(
  text: string,
  sources: readonly DecorationSource[],
  options: InlineRenderOptions,
): VChild[] {
  if (text === '') return []
  const doc = Text.of([text])
  const ctx: RenderContext = { doc, tree: parseInlineMarkdown(text), cursor: NO_CURSOR, ...options }
  const line = composeLines(
    doc,
    sources.map((source) => source(ctx)),
  )[0]
  return line && 'children' in line ? line.children : [text]
}
