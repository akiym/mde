import type { Text } from '@codemirror/state'
import type { SyntaxNode, Tree } from '@lezer/common'

import katex from 'katex'

import type { Deco, DecorationSource, RenderContext, Widget } from './model.ts'

import { enclosingQuotes } from './blockquote.ts'
import { collectCodeBlockLines, RAW_HTML_BLOCKS } from './codeFence.ts'
import { h, raw } from './h.ts'
import { cursorOnLine, cursorOverlaps } from './model.ts'

export class MathWidget implements Widget {
  readonly key: string
  constructor(
    readonly tex: string,
    readonly isBlock: boolean,
  ) {
    this.key = `math:${isBlock ? 'block' : 'inline'}:${tex}`
  }
  render() {
    const base = this.isBlock ? 'cm-math-block' : 'cm-math-inline'
    try {
      return h(
        'span',
        { class: base },
        raw(katex.renderToString(this.tex, { throwOnError: false, displayMode: this.isBlock })),
      )
    } catch {
      return h('span', { class: `${base} cm-math-widget-error` }, this.tex)
    }
  }
}

const BLOCK_DELIMITER_RE = /\$\$/g
// 閉じの $ の直後が数字なら閉じにしない(Pandoc と同じ)。「$100から$200」のような金額を数式にしない。
// 中身にはエスケープしていない $ を含めない(閉じにならない $ を飛び越えて後ろの $ まで伸ばさない)
const INLINE_MATH_RE = /(?<![\\$])\$(?!\$)(?!\s)((?:\\.|[^\\$])+?)(?<!\s)\$(?!\d)/g

// $ はパーサの記法ではないので、パーサが別の意味を与えた範囲(コード、URL、生の HTML)の中の $ は
// 数式の区切りにしない
const NON_MATH_NODES = new Set([
  'InlineCode',
  'URL',
  'Autolink',
  'HTMLTag',
  'Comment',
  'ProcessingInstruction',
  ...RAW_HTML_BLOCKS,
])
const insideNonMath = (tree: Tree, pos: number): boolean => {
  for (let node: SyntaxNode | null = tree.resolveInner(pos, 1); node; node = node.parent) {
    if (NON_MATH_NODES.has(node.name)) return true
  }
  return false
}

interface BlockMath {
  from: number
  to: number
  startLine: number
  endLine: number
  tex: string
}

function findBlockMathRanges({ doc, tree }: RenderContext): BlockMath[] {
  const codeBlockLines = collectCodeBlockLines(tree, doc)
  const text = doc.toString()
  const delimiters = [...text.matchAll(BLOCK_DELIMITER_RE)]
    .map((m) => m.index)
    .filter((pos) => !codeBlockLines.has(doc.lineAt(pos).number) && !insideNonMath(tree, pos))
  const found: BlockMath[] = []
  let open: number | null = null
  for (const pos of delimiters) {
    // ディスプレイ数式は空行を含められない。空行をまたぐなら前の $$ は閉じないものとして捨て、ここから組を
    // 数え直す(そうしないと、対応の取れない $$ が後ろの段落の $$ まで見出しや本文ごと飲み込む)
    if (open === null || hasBlankLineBetween(doc, open, pos)) {
      open = pos
      continue
    }
    const from = open
    const to = pos + 2
    open = null
    const tex = text.slice(from + 2, to - 2)
    if (tex === '') continue
    found.push({
      from,
      to,
      startLine: doc.lineAt(from).number,
      endLine: doc.lineAt(to).number,
      tex: withoutQuoteMarks(tex, enclosingQuotes(tree.resolve(from, 1)).depth).trim(),
    })
  }
  return found
}

/**
 * 引用の中の数式は 2 行目から行頭に引用の > が付くので、開きの $$ を囲む引用の深さの数だけ除く。
 * 引用の外の数式の行頭の > は TeX の一部なので残す
 */
function withoutQuoteMarks(tex: string, depth: number): string {
  if (depth === 0) return tex
  const marks = new RegExp(`^(?:[ \\t]*>){1,${depth}}`)
  return tex
    .split('\n')
    .map((line, i) => (i === 0 ? line : line.replace(marks, '')))
    .join('\n')
}

// 引用の中の段落の区切りは > だけの行になる
const BLANK_LINE_RE = /^[\s>]*$/

function hasBlankLineBetween(doc: Text, from: number, to: number): boolean {
  const last = doc.lineAt(to).number
  for (let n = doc.lineAt(from).number + 1; n < last; n++) {
    if (BLANK_LINE_RE.test(doc.line(n).text)) return true
  }
  return false
}

export const mathBlockSource: DecorationSource = (ctx) => {
  const decos: Deco[] = []
  for (const m of findBlockMathRanges(ctx)) {
    if (cursorOverlaps(ctx.cursor, m.startLine, m.endLine)) continue
    decos.push({ kind: 'replace', from: m.from, to: m.to, widget: new MathWidget(m.tex, true) })
  }
  return decos
}

export const mathInlineSource: DecorationSource = (ctx) => {
  const { doc, tree, cursor } = ctx
  const decos: Deco[] = []
  const codeBlockLines = collectCodeBlockLines(tree, doc)
  const blockRanges = findBlockMathRanges(ctx)

  for (let n = 1; n <= doc.lines; n++) {
    if (codeBlockLines.has(n) || cursorOnLine(cursor, n)) continue
    const line = doc.line(n)
    for (const match of line.text.matchAll(INLINE_MATH_RE)) {
      const from = line.from + match.index
      const to = from + match[0].length
      if (blockRanges.some((r) => r.from <= from && r.to >= to)) continue
      if (insideNonMath(tree, from) || insideNonMath(tree, to - 1)) continue
      decos.push({ kind: 'replace', from, to, widget: new MathWidget(match[1]!, false) })
    }
  }
  return decos
}
