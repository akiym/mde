import type { SyntaxNode, Tree } from '@lezer/common'

import { Text } from '@codemirror/state'

import { blockquoteSource } from './blockquote.ts'
import { bulletListSource } from './bulletList.ts'
import { checkboxSource } from './checkbox.ts'
import { codeFenceBackgroundSource } from './codeFenceBackground.ts'
import { composeLines } from './compose.ts'
import { h, toHTML } from './h.ts'
import { headingSource } from './heading.ts'
import { highlightSource } from './highlight.ts'
import { horizontalRuleSource } from './horizontalRule.ts'
import { imageSource } from './image.ts'
import { indentSource } from './indent.ts'
import { inlineMarkSource } from './inlineMark.ts'
import { linkSource } from './link.ts'
import { mathBlockSource, mathInlineSource } from './math.ts'
import { mermaidSource } from './mermaid.ts'
import { NO_CURSOR, type Deco, type DecorationSource, type RenderContext } from './model.ts'
import { parseMarkdown, preloadCodeLanguages } from './parser.ts'
import { tableSource } from './table.ts'
import { urlSource } from './url.ts'
import { whitespaceSource } from './whitespace.ts'

/**
 * editor と同じ優先順位の順(前ほど優先され、mark は内側になり、replace は勝つ)。
 * highlightSource が先頭なのは、editor の syntaxHighlighting が Prec.high で他の装飾より前に来るため
 */
export const defaultSources: readonly DecorationSource[] = [
  highlightSource,
  urlSource,
  checkboxSource,
  linkSource(),
  horizontalRuleSource,
  headingSource,
  blockquoteSource,
  bulletListSource,
  inlineMarkSource,
  imageSource,
  mathBlockSource,
  mathInlineSource,
  tableSource,
  codeFenceBackgroundSource,
  whitespaceSource,
  indentSource,
  mermaidSource,
]

export interface Heading {
  level: number
  text: string
  id: string
}

export interface RenderOptions {
  dark?: boolean
  plugins?: readonly DecorationSource[]
  headingIds?: (index: number, text: string) => string
  basePath?: string | null
  imageUrl?: (absolutePath: string) => string
}

export interface RenderResult {
  html: string
  headings: Heading[]
}

const HEADING_LEVEL = /^(?:ATXHeading|SetextHeading)([1-6])$/

/**
 * 見出しの本文。# と setext の下線(HeaderMark)と、引用の中の 2 行目以降の > (QuoteMark)を除き、
 * 複数行の setext 見出しの行の継ぎ目は空白 1 つにする
 */
function headingText(doc: Text, node: SyntaxNode): string {
  let text = ''
  let pos = node.from
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.name !== 'HeaderMark' && child.name !== 'QuoteMark') continue
    text += doc.sliceString(pos, child.from)
    pos = child.to
  }
  text += doc.sliceString(pos, node.to)
  return text.replace(/\s*\n\s*/g, ' ').trim()
}

function collectHeadings(
  doc: Text,
  tree: Tree,
  headingIds: RenderOptions['headingIds'],
): { headings: Heading[]; lines: number[] } {
  const headings: Heading[] = []
  const lines: number[] = []
  tree.iterate({
    enter(node) {
      const level = HEADING_LEVEL.exec(node.name)?.[1]
      if (!level) return
      const line = doc.lineAt(node.from)
      const text = headingText(doc, node.node)
      headings.push({
        level: Number(level),
        text,
        id: headingIds ? headingIds(headings.length, text) : '',
      })
      lines.push(line.number)
      return false
    },
  })
  return { headings, lines }
}

export function renderMarkdownSync(source: string, options: RenderOptions = {}): RenderResult {
  // EditorState と同じ改行の扱いにする
  const doc = Text.of(source.split(/\r\n?|\n/))
  const tree = parseMarkdown(doc)
  const ctx: RenderContext = {
    doc,
    tree,
    cursor: NO_CURSOR,
    dark: options.dark ?? false,
    basePath: options.basePath ?? null,
    imageUrl: options.imageUrl ?? ((p) => p),
  }
  const sources = options.plugins ?? defaultSources
  const decos = sources.map((source) => source(ctx))
  const { headings, lines } = collectHeadings(doc, tree, options.headingIds)
  if (options.headingIds) {
    // 最も低い優先順位で足す。見出しの行クラスより後ろに id が付く
    decos.push(
      headings.map((heading, i): Deco => ({
        kind: 'line',
        line: lines[i],
        class: '',
        attrs: { id: heading.id },
      })),
    )
  }
  const root = h(
    'div',
    { class: `cm-editor mde-markdown mde-static${ctx.dark ? ' mde-dark' : ''}` },
    h(
      'div',
      { class: 'cm-scroller' },
      h('div', { class: 'cm-content cm-lineWrapping' }, ...composeLines(doc, decos)),
    ),
  )
  return { html: toHTML(root), headings }
}

export async function renderMarkdown(
  source: string,
  options: RenderOptions = {},
): Promise<RenderResult> {
  try {
    await preloadCodeLanguages(source)
  } catch {
    // 読み込めない言語は色無しで出す
  }
  return renderMarkdownSync(source, options)
}

/** data-indeterminate の付いたチェックボックスを indeterminate にする。HTML を差し込んだ後に呼ぶ */
export function hydrateCheckboxes(root: ParentNode): void {
  for (const input of root.querySelectorAll<HTMLInputElement>('input[data-indeterminate]')) {
    input.indeterminate = true
  }
}
