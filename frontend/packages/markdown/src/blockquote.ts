import type { SyntaxNode } from '@lezer/common'

import type { Deco, DecorationSource, Widget } from './model.ts'

import { h, type VNode } from './h.ts'
import {
  QUOTE_BORDER_WIDTH,
  quotePrefixLength,
  type ReplacedRange,
  visualColumn,
} from './hangingIndent.ts'
import { cursorOverlaps } from './model.ts'

export const blockquoteBorder = (): VNode => h('span', { class: 'cm-blockquote-border' })

/** node 自身と祖先の引用のうち、いちばん内側の引用と、引用の深さ */
export function enclosingQuotes(node: SyntaxNode): { innermost: SyntaxNode | null; depth: number } {
  let innermost: SyntaxNode | null = null
  let depth = 0
  for (let n: SyntaxNode | null = node; n; n = n.parent) {
    if (n.name !== 'Blockquote') continue
    innermost ??= n
    depth++
  }
  return { innermost, depth }
}

const borderWidgets = new Map<number, Widget>()

/** count 本の罫線を並べる widget */
function borderWidget(count: number): Widget {
  let widget = borderWidgets.get(count)
  if (!widget) {
    widget = {
      key: `blockquote-border:${count}`,
      render: () =>
        count === 1
          ? blockquoteBorder()
          : h('span', {}, ...Array.from({ length: count }, blockquoteBorder)),
    }
    borderWidgets.set(count, widget)
  }
  return widget
}

export const blockquoteSource: DecorationSource = ({ doc, tree, cursor }) => {
  const decos: Deco[] = []
  /** 引用の中の行すべて(生のまま見せる引用も含む) */
  const quoteLines = new Set<number>()
  /** 行 → その行に罫線を引く引用の数(カーソルのある引用は > を生のまま見せるので数えない) */
  const lineDepth = new Map<number, number>()
  const lineQuoteColumn = new Map<number, number>()

  tree.iterate({
    enter(node) {
      if (node.name !== 'Blockquote') return
      const firstLine = doc.lineAt(node.from)
      const startLine = firstLine.number
      const endLine = doc.lineAt(node.to).number
      for (let i = startLine; i <= endLine; i++) quoteLines.add(i)
      if (cursorOverlaps(cursor, startLine, endLine)) return
      const column = node.from - firstLine.from
      for (let i = startLine; i <= endLine; i++) {
        lineDepth.set(i, (lineDepth.get(i) ?? 0) + 1)
        if (!lineQuoteColumn.has(i)) lineQuoteColumn.set(i, column)
      }
    },
  })

  const pushIndent = (lineNum: number, indent: number) =>
    decos.push({
      kind: 'line',
      line: lineNum,
      class: 'cm-blockquote-line',
      attrs: { style: `--mde-quote-indent: ${indent}ch` },
    })

  /** 行 → 罫線に置き換える > の範囲(続く空白 1 つを含む)。行内の順に並ぶ */
  const lineMarks = new Map<number, [number, number][]>()
  if (lineDepth.size > 0) {
    tree.iterate({
      enter(node) {
        if (node.name !== 'QuoteMark') return
        const line = doc.lineAt(node.from)
        if (!lineDepth.has(line.number)) return
        let end = node.to
        if (end < doc.length && doc.sliceString(end, end + 1) === ' ') end++
        let marks = lineMarks.get(line.number)
        if (!marks) lineMarks.set(line.number, (marks = []))
        marks.push([node.from, end])
      },
    })
  }

  for (const [lineNum, depth] of lineDepth) {
    const line = doc.line(lineNum)
    const marks = lineMarks.get(lineNum) ?? []
    const replaced: ReplacedRange[] = []
    if (marks.length === 0) {
      // > の無い継続行。続いている引用の深さの分だけ罫線を並べる
      const column = lineQuoteColumn.get(lineNum) ?? 0
      const start = Math.min(line.from + column, line.to)
      let end = start
      while (end < line.to) {
        const ch = doc.sliceString(end, end + 1)
        if (ch !== ' ' && ch !== '\t') break
        end++
      }
      const widget = borderWidget(depth)
      if (end > start) {
        decos.push({ kind: 'replace', from: start, to: end, widget })
      } else {
        decos.push({ kind: 'widget', pos: start, side: 0, widget })
      }
      replaced.push({
        from: start - line.from,
        to: end - line.from,
        width: depth * QUOTE_BORDER_WIDTH,
      })
    } else {
      // 印の無い内側の引用が続いている行(> > a の次の > b)は、最後の印に内側の分の罫線も足す
      const extra = Math.max(0, depth - marks.length)
      marks.forEach(([from, to], i) => {
        const count = i === marks.length - 1 ? 1 + extra : 1
        decos.push({ kind: 'replace', from, to, widget: borderWidget(count) })
        replaced.push({
          from: from - line.from,
          to: to - line.from,
          width: count * QUOTE_BORDER_WIDTH,
        })
      })
    }
    pushIndent(lineNum, visualColumn(line.text, replaced.at(-1)!.to, replaced))
  }

  // 生のまま見せる引用の行も、折り返した行が > の後ろから始まるようにする(> は文字のままの幅)
  for (const lineNum of quoteLines) {
    if (lineDepth.has(lineNum)) continue
    const { text } = doc.line(lineNum)
    const prefix = quotePrefixLength(text)
    if (prefix > 0) pushIndent(lineNum, visualColumn(text, prefix))
  }

  return decos
}
