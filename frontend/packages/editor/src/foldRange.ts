import { type ListMarkerMatch, matchListMarker } from '@akiym/mde-markdown'
import { foldedRanges, syntaxTree } from '@codemirror/language'
import { type EditorState, type Line } from '@codemirror/state'

import { isCodeBlockLine } from './codeBlock.ts'
import { indentInsideQuotes, quoteDepth } from './listSyntax.ts'

export interface FoldRange {
  from: number
  to: number
}

export interface ListItem {
  type: 'list'
  indent: number
}

export interface HeadingItem {
  type: 'heading'
  level: number
}

export type FoldableItem = ListItem | HeadingItem

export function parseListItem(lineText: string): ListItem | null {
  const match = matchListMarker(lineText)
  return match ? { type: 'list', indent: match.indent } : null
}

export function parseHeading(lineText: string): HeadingItem | null {
  const match = lineText.match(/^(#{1,6})\s+/)
  return match ? { type: 'heading', level: match[1].length } : null
}

const SETEXT_HEADING = /^SetextHeading([12])$/

/**
 * 行が見出しの先頭なら、その見出し。ATX は行の文字列で分かるが、setext（=== / ---）は
 * 下線が次の行にあるので構文木で判定する。コードブロックの中の行は見出しにしない
 */
function headingAt(state: EditorState, line: Line): HeadingItem | null {
  if (isCodeBlockLine(state, line)) return null
  const atx = parseHeading(line.text)
  if (atx) return atx
  const cursor = syntaxTree(state).cursorAt(line.from, 1)
  do {
    const match = SETEXT_HEADING.exec(cursor.name)
    if (match) {
      // 複数行の本文や下線の行ではなく、見出しの最初の行だけを見出しとして扱う
      if (state.doc.lineAt(cursor.from).number !== line.number) return null
      return { type: 'heading', level: Number(match[1]) }
    }
  } while (cursor.parent())
  return null
}

export function foldableItemAt(state: EditorState, line: Line): FoldableItem | null {
  return headingAt(state, line) || parseListItem(line.text)
}

export function calculateFoldRangeForList(
  state: EditorState,
  lineNumber: number,
  currentItem: ListItem,
): FoldRange | null {
  const doc = state.doc
  const depth = quoteDepth(doc.line(lineNumber).text)

  let lastChildLine = lineNumber
  for (let i = lineNumber + 1; i <= doc.lines; i++) {
    const line = doc.line(i)
    const lineText = line.text

    if (lineText.trim() === '') break

    // 項目と同じ深さ以下から始まるコードブロックは項目に含まれない
    if (isCodeBlockLine(state, line)) {
      if (indentInsideQuotes(lineText, depth) <= currentItem.indent) break
      lastChildLine = i
      continue
    }

    const item = parseListItem(lineText)

    if (!item) {
      lastChildLine = i
      continue
    }

    if (item.indent > currentItem.indent) {
      lastChildLine = i
      continue
    }

    break
  }

  if (lastChildLine === lineNumber) return null

  // 親の行はそのまま編集できる行として残し、子だけを隠す
  return {
    from: doc.line(lineNumber).to,
    to: doc.line(lastChildLine).to,
  }
}

/** リストの畳みは親の行末から、見出しの畳みは行頭から始まるので、始点で見分けられる */
export function isListFold(state: EditorState, from: number): boolean {
  return state.doc.lineAt(from).to === from
}

export function foldStartingAt(state: EditorState, from: number): FoldRange | null {
  let found: FoldRange | null = null
  foldedRanges(state).between(from, from, (rangeFrom, rangeTo) => {
    if (rangeFrom === from) found = { from: rangeFrom, to: rangeTo }
  })
  return found
}

/** 見出しの節の最後の行(次の同じか上のレベルの見出しの前の行。無ければ文末) */
function headingSectionEnd(state: EditorState, lineNumber: number, level: number): number {
  for (let i = lineNumber + 1; i <= state.doc.lines; i++) {
    const heading = headingAt(state, state.doc.line(i))
    if (heading && heading.level <= level) return i - 1
  }
  return state.doc.lines
}

export function calculateFoldRangeForHeading(
  state: EditorState,
  lineNumber: number,
  currentItem: HeadingItem,
): FoldRange | null {
  const end = headingSectionEnd(state, lineNumber, currentItem.level)
  if (end === lineNumber) return null
  return { from: state.doc.line(lineNumber).from, to: state.doc.line(end).to }
}

export function calculateFoldRange(state: EditorState, lineNumber: number): FoldRange | null {
  const line = state.doc.line(lineNumber)
  if (isCodeBlockLine(state, line)) return null

  const item = foldableItemAt(state, line)
  if (!item) return null
  return item.type === 'list'
    ? calculateFoldRangeForList(state, lineNumber, item)
    : calculateFoldRangeForHeading(state, lineNumber, item)
}

export const isFoldedAt = (state: EditorState, from: number): boolean =>
  foldStartingAt(state, from) !== null

export function findFoldableParent(
  state: EditorState,
  lineNumber: number,
): { lineNumber: number; item: FoldableItem } | null {
  const doc = state.doc
  const currentLine = doc.line(lineNumber)
  const currentItem = foldableItemAt(state, currentLine)

  if (currentItem) {
    const range = calculateFoldRange(state, lineNumber)
    if (range) {
      return { lineNumber, item: currentItem }
    }
  }

  for (let i = lineNumber - 1; i >= 1; i--) {
    const line = doc.line(i)
    const item = foldableItemAt(state, line)

    if (!item) continue
    // 字下げは親の候補と同じ引用の中で比べる(引用の中のリストの indent は印を剥がした後の長さ)
    if (
      item.type === 'list' &&
      item.indent >= indentInsideQuotes(currentLine.text, quoteDepth(line.text))
    ) {
      continue
    }

    const range = calculateFoldRange(state, i)
    if (range && range.to >= currentLine.from) {
      return { lineNumber: i, item }
    }
  }

  return null
}

export function findFoldTarget(
  state: EditorState,
): { lineNumber: number; item: FoldableItem } | null {
  const cursorLine = state.doc.lineAt(state.selection.main.head)
  const item = foldableItemAt(state, cursorLine)

  if (item) {
    return { lineNumber: cursorLine.number, item }
  }

  return findFoldableParent(state, cursorLine.number)
}

export function getChildrenEndLine(
  state: EditorState,
  startLineNumber: number,
  item: FoldableItem,
): number {
  if (item.type === 'heading') return headingSectionEnd(state, startLineNumber, item.level)
  const doc = state.doc
  let endLine = startLineNumber
  for (let i = startLineNumber + 1; i <= doc.lines; i++) {
    const currentItem = parseListItem(doc.line(i).text)
    if (currentItem && currentItem.indent <= item.indent) break
    endLine = i
  }
  return endLine
}

/** 子を持つリスト項目の行なら、その畳みの範囲と記号 */
export function listFoldAt(
  state: EditorState,
  lineNumber: number,
): { range: FoldRange; marker: ListMarkerMatch } | null {
  const line = state.doc.line(lineNumber)
  const marker = matchListMarker(line.text)
  if (!marker) return null
  const range = calculateFoldRange(state, lineNumber)
  return range && range.from === line.to ? { range, marker } : null
}
