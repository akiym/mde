import type { Text } from '@codemirror/state'
import type { Tree } from '@lezer/common'

import type { Deco, DecorationSource, CursorLines, Widget } from './model.ts'

import { matchCheckbox } from './checkbox.ts'
import { h } from './h.ts'
import { QUOTE_PREFIX_PATTERN, quoteBorderRanges, visualColumn } from './hangingIndent.ts'
import { listItemLines, startsListItem } from './listLines.ts'

const bulletChars = ['•', '◦', '▪']

class BulletWidget implements Widget {
  readonly key: string
  constructor(readonly depth: number) {
    this.key = `bullet:${depth}`
  }
  render() {
    return h('span', { class: 'cm-bullet-marker' }, bulletChars[this.depth % bulletChars.length]!)
  }
}

class OrderedListWidget implements Widget {
  readonly key: string
  constructor(
    readonly displayNumber: number,
    readonly delimiter: '.' | ')',
  ) {
    this.key = `ordered:${displayNumber}${delimiter === ')' ? ')' : ''}`
  }
  render() {
    const text = `${this.displayNumber}${this.delimiter}`
    // 幅を文字数の ch にそろえる。auto だとフォントによって 2ch をわずかに超え、後ろに置いた
    // 幅 100% の widget(数式や mermaid)が 1 行目に収まらずに次の行へ送られる
    return h(
      'span',
      { class: 'cm-bullet-marker cm-bullet-ordered', style: `width: ${text.length}ch` },
      text,
    )
  }
}

// 引用の中のリストも同じ正規表現で見る。引用の印を剥がした残りを indent にし、offset は行頭から数える
const unorderedListRegex = new RegExp(String.raw`^(${QUOTE_PREFIX_PATTERN})(\s*)([-*+])(\s+)`)
const orderedListRegex = new RegExp(String.raw`^(${QUOTE_PREFIX_PATTERN})(\s*)(\d+[.)])(\s+)`)
const thematicBreakRegex = new RegExp(
  String.raw`^${QUOTE_PREFIX_PATTERN}\s*([-*_])(?:[ \t]*\1){2,}[ \t]*$`,
)

/** `* * *` や `- - -` は箇条書きではなく水平線 */
export const isThematicBreak = (text: string): boolean => thematicBreakRegex.test(text)

export interface ListMarkerMatch {
  /** 引用の印を剥がした後の字下げの長さ。リストの深さはこれで決める */
  indent: number
  /** 行頭から記号までの長さ */
  offset: number
  /** 行頭から中身(記号の後の空白の次)までの長さ */
  contentOffset: number
  marker: string
  ordered: boolean
}

export function matchListMarker(text: string): ListMarkerMatch | null {
  if (isThematicBreak(text)) return null
  const m = text.match(unorderedListRegex) ?? text.match(orderedListRegex)
  if (!m) return null
  const offset = m[1]!.length + m[2]!.length
  return {
    indent: m[2]!.length,
    offset,
    contentOffset: offset + m[3]!.length + m[4]!.length,
    marker: m[3]!,
    ordered: /^\d/.test(m[3]!),
  }
}

const leadingWhitespace = (text: string): number => text.length - text.trimStart().length

// Map は走査中に削除しても安全なので Array.from は不要
function pruneDeeperCounters(counters: Map<number, number>, indent: number) {
  for (const key of counters.keys()) {
    if (key > indent) counters.delete(key)
  }
}

/**
 * 番号付きリストの項目の行 → 何番目の項目か(1 始まり。書かれた数字は使わない)。
 * 同じリストかどうかはパーサで決めるので、インデントせずに続けた行(遅延継続行)を挟んでも番号が続く。
 * CommonMark では「1. 」の中身の桁(3)より浅い字下げは入れ子にならず同じリストの項目になるが、
 * この editor は 2 スペースで字下げして入れ子にするので、同じリストの中でも字下げの桁ごとに数える
 */
function orderedItemNumbers(tree: Tree, doc: Text): Map<number, number> {
  const numbers = new Map<number, number>()
  tree.iterate({
    enter(node) {
      if (node.name !== 'OrderedList') return
      const counterByColumn = new Map<number, number>()
      for (let item = node.node.firstChild; item; item = item.nextSibling) {
        if (item.name !== 'ListItem') continue
        const mark = item.getChild('ListMark')
        if (!mark) continue
        if (!startsListItem(doc, mark.from)) continue
        const line = doc.lineAt(mark.from)
        const column = mark.from - line.from
        pruneDeeperCounters(counterByColumn, column)
        const count = (counterByColumn.get(column) ?? 0) + 1
        counterByColumn.set(column, count)
        numbers.set(line.number, count)
      }
    },
  })
  return numbers
}

function collectRawLines(doc: Text, cursor: CursorLines, listLines: Set<number>): Set<number> {
  if (cursor.from === -1) return new Set()

  const rawLines = new Set<number>()
  for (let n = cursor.from; n <= cursor.to; n++) {
    rawLines.add(n)
  }

  let maxIndent = Infinity
  for (let n = cursor.from; n <= cursor.to; n++) {
    const m = listLines.has(n) ? matchListMarker(doc.line(n).text) : null
    if (m) {
      maxIndent = Math.min(maxIndent, m.indent)
    }
  }
  if (maxIndent === Infinity || maxIndent === 0) return rawLines

  let needIndent = maxIndent
  for (let n = cursor.from - 1; n >= 1 && needIndent > 0; n--) {
    const text = doc.line(n).text

    if (text.trim() === '') continue

    const m = listLines.has(n) ? matchListMarker(text) : null
    if (!m) {
      const textIndent = leadingWhitespace(text)
      if (textIndent < needIndent) break
      continue
    }

    if (m.indent < needIndent) {
      rawLines.add(n)
      needIndent = m.indent
    }
  }

  return rawLines
}

export const bulletListSource: DecorationSource = ({ doc, tree, cursor }) => {
  const decos: Deco[] = []
  const listLines = listItemLines(tree, doc)
  const rawLines = collectRawLines(doc, cursor, listLines)
  const orderedNumbers = orderedItemNumbers(tree, doc)

  for (let n = 1; n <= doc.lines; n++) {
    if (!listLines.has(n)) continue
    const line = doc.line(n)
    const m = matchListMarker(line.text)
    if (!m) continue
    const raw = rawLines.has(n)
    if (!raw) {
      const from = line.from + m.offset
      const to = from + m.marker.length
      // 区切り(. か ))は書いたとおりに出す。CommonMark では区切りが変わると別のリストになる
      const widget = m.ordered
        ? new OrderedListWidget(orderedNumbers.get(n) ?? 1, m.marker.endsWith(')') ? ')' : '.')
        : new BulletWidget(Math.floor(m.indent / 2))
      decos.push({ kind: 'replace', from, to, widget })
    }
    // 折り返した行が記号やチェックボックスの下に潜らないように、中身の始まる桁まで行をぶら下げ
    // インデントにする。記号を生のまま見せる行にも付けて、カーソルの出入りで折り返しの位置が動かないようにする。
    // チェックボックスの widget は元の [ ] と同じ 3ch(styles.css)なので文字のまま数えてよい。
    // 生のまま見せる行は、同じ引用にカーソルがあって > も生のままなので文字のままの幅で数える
    let contentOffset = m.contentOffset
    const checkbox = matchCheckbox(line.text)
    if (checkbox) {
      contentOffset = checkbox.offset + 3
      while (contentOffset < line.text.length && /[ \t]/.test(line.text[contentOffset]!)) {
        contentOffset++
      }
    }
    const indent = visualColumn(line.text, contentOffset, raw ? [] : quoteBorderRanges(line.text))
    decos.push({
      kind: 'line',
      line: n,
      class: 'cm-list-line',
      attrs: { style: `--mde-list-indent: ${indent}ch` },
    })
  }

  return decos
}
