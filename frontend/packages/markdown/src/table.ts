import type { Deco, DecorationSource, Widget } from './model.ts'

import { matchListMarker } from './bulletList.ts'
import { collectCodeBlockLines, collectHtmlBlockLines } from './codeFence.ts'
import { h, type VChild } from './h.ts'
import { highlightSource } from './highlight.ts'
import { imageSource } from './image.ts'
import { type InlineRenderOptions, renderInline } from './inline.ts'
import { inlineMarkSource } from './inlineMark.ts'
import { linkSource } from './link.ts'
import { listItemLines } from './listLines.ts'
import { mathInlineSource } from './math.ts'
import { cursorOverlaps } from './model.ts'
import {
  type Alignment,
  getAlignments,
  isTableRow,
  isTableStart,
  parseTableCells,
} from './tableSyntax.ts'
import { urlSource } from './url.ts'

export interface TableData {
  headers: string[]
  alignments: Alignment[]
  rows: string[][]
}

export type CellRenderOptions = InlineRenderOptions

// 表の中では行をまたぐ装飾(表・コードフェンス・ブロック数式)は要らない
const cellSources: readonly DecorationSource[] = [
  highlightSource,
  urlSource,
  linkSource(),
  inlineMarkSource,
  imageSource,
  mathInlineSource,
]

/** セルの文字列を 1 行の Markdown として、本文と同じインライン装飾で描く */
export function renderCell(text: string, options: CellRenderOptions): VChild[] {
  return renderInline(text, cellSources, options)
}

export class TableWidget implements Widget {
  readonly key: string
  constructor(
    readonly table: TableData,
    readonly source: string,
    readonly options: CellRenderOptions,
    /** 表の前の字下げ(リスト項目の中の表)。widget の中に同じ文字で入れて、ほかの行の本文と桁を揃える */
    readonly indent = '',
  ) {
    // basePath は画像の解決先を変えるので同一性に含める
    this.key = `table:${options.basePath ?? ''}:${indent}:${source}`
  }
  render() {
    const { headers, alignments, rows } = this.table
    const attrs = (i: number) => (alignments[i] ? { style: `text-align: ${alignments[i]};` } : {})
    // thead に分けると、表の高さを行数分に広げたときの余りが tbody の行にだけ配られるので、
    // ヘッダ行も含めて 1 つの tbody に入れる
    const trs = [
      h(
        'tr',
        {},
        ...headers.map((header, i) => h('th', attrs(i), ...renderCell(header, this.options))),
      ),
      ...rows.map((row) =>
        h(
          'tr',
          {},
          ...headers.map((_, i) => h('td', attrs(i), ...renderCell(row[i] || '', this.options))),
        ),
      ),
    ]
    // 元の行数(ヘッダ + 区切り + データ行)。CSS が表の高さをこの行数分に合わせる
    const lines = rows.length + 2
    return h(
      'span',
      { class: 'cm-table-block', style: `--mde-table-lines: ${lines};` },
      ...(this.indent ? [h('span', { class: 'cm-table-indent' }, this.indent)] : []),
      h('table', {}, h('tbody', {}, ...trs)),
    )
  }
}

export const tableSource: DecorationSource = ({ doc, tree, cursor, dark, basePath, imageUrl }) => {
  const decos: Deco[] = []
  // コードと生の HTML の中の | で始まる行は表にしない
  const skipLines = collectCodeBlockLines(tree, doc)
  for (const n of collectHtmlBlockLines(tree, doc)) skipLines.add(n)
  const listLines = listItemLines(tree, doc)

  /** 表の 1 行目になりうる行なら、表の文字列が始まる位置(行頭からの文字数)。でなければ -1 */
  const tableTextStart = (text: string, lineNum: number): number => {
    const indent = /^[ \t]*/.exec(text)![0].length
    if (text.startsWith('|', indent)) return indent
    // リスト項目の 1 行目から始まる表(- | a |)。GFM ではリスト項目の中身の表になる
    const marker = listLines.has(lineNum) ? matchListMarker(text) : null
    if (!marker) return -1
    return text.startsWith('|', marker.contentOffset) ? marker.contentOffset : -1
  }

  let lineNum = 1
  while (lineNum <= doc.lines) {
    const first = doc.line(lineNum)
    const start = skipLines.has(lineNum) ? -1 : tableTextStart(first.text, lineNum)
    if (start < 0) {
      lineNum++
      continue
    }

    const startLine = lineNum
    const tableLines = [first.text.slice(start)]
    lineNum++
    // コードフェンスや HTML ブロックは段落を割り込むので、表はその手前で終わる
    while (lineNum <= doc.lines && !skipLines.has(lineNum)) {
      const text = doc.line(lineNum).text
      if (!isTableRow(text)) break
      tableLines.push(text)
      lineNum++
    }

    if (tableLines.length < 2 || !isTableStart(tableLines[0]!, tableLines[1]!)) continue

    const endLine = startLine + tableLines.length - 1
    if (cursorOverlaps(cursor, startLine, endLine)) continue

    const table: TableData = {
      headers: parseTableCells(tableLines[0]!),
      alignments: getAlignments(tableLines[1]!),
      rows: tableLines.slice(2).map(parseTableCells),
    }
    // 字下げした表は行頭から置き換えて字下げを widget の中に入れる。リスト項目の 1 行目から
    // 始まる表は、リストの記号を残して表の文字列から置き換える
    const startsAfterMarker = !/^[ \t]*$/.test(first.text.slice(0, start))
    decos.push({
      kind: 'replace',
      from: startsAfterMarker ? first.from + start : first.from,
      to: doc.line(endLine).to,
      widget: new TableWidget(
        table,
        tableLines.join('\n'),
        { dark, basePath, imageUrl },
        startsAfterMarker ? '' : first.text.slice(0, start),
      ),
    })
  }
  return decos
}
