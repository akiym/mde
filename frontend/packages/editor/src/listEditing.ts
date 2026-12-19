import {
  CHECKBOX_CHAR_CLASS,
  codeBlockContentLines,
  fencedCodeAt,
  matchCheckbox,
  matchListMarker,
  QUOTE_PREFIX_PATTERN,
} from '@akiym/mde-markdown'
import { syntaxTree } from '@codemirror/language'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'

import { isCodeBlockLine } from './codeBlock.ts'
import { adjustBlockIndent, bulletPrefixLength, getLineIndent } from './listSyntax.ts'

// [ ] の中に書ける文字は描画(matchCheckbox)と同じ
const CHECKBOX = String.raw`\[${CHECKBOX_CHAR_CLASS}\]`
// 引用の中のリストは、表示(bulletList.ts)と同じく引用の印(> と空白 1 つ)の後ろを通常のリストと同じに扱う。
// 字下げは印の後ろに入れる。リストの中の引用の中のリスト(- > - a)は対象にしない
const QUOTE = QUOTE_PREFIX_PATTERN

// チェックボックスとして扱うのは順序なしリストの `- [ ]` だけ。`1. [ ]` の `[ ]` は本文
const EMPTY_LIST_ITEM_REGEX = new RegExp(String.raw`^\s*(?:[-*+]\s+(?:${CHECKBOX}\s*)?|\d+\.\s+)$`)

const splitClipboardLines = (text: string): string[] => {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  // 行単位の cut は末尾に改行を含む
  while (lines.length > 0 && lines[lines.length - 1].trim() === '') lines.pop()
  return lines
}

// 貼り先に合わせて平行移動できるのは、1 行目のリスト項目を基準にネストしたブロックだけ。
// 基準より浅い行や裸の段落が混じると移動後に構造が崩れるので対象外
const isListBlock = (lines: string[], first: ListItemMatch): boolean => {
  const baseIndent = first.indent.length
  for (const line of lines.slice(1)) {
    if (line.trim() === '') continue
    const indent = getLineIndent(line)
    if (indent < baseIndent) return false
    if (indent === baseIndent && !splitListItem(line)) return false
  }
  return true
}

const pasteListBlock = (view: EditorView, lines: string[]): boolean => {
  const { state } = view
  const { main } = state.selection
  if (!main.empty) return false
  const line = state.doc.lineAt(main.head)
  if (!EMPTY_LIST_ITEM_REGEX.test(line.text)) return false

  const delta = getLineIndent(line.text) - getLineIndent(lines[0])
  const insert = adjustBlockIndent(lines.join('\n'), delta)
  view.dispatch({
    changes: { from: line.from, to: line.to, insert },
    selection: { anchor: line.from + insert.length },
    userEvent: 'input.paste',
  })
  return true
}

const pastePlainLines = (view: EditorView, text: string): boolean => {
  const lines = text.split(/\r?\n/)
  if (lines.length <= 1) return false

  const { state } = view
  const { selection } = state
  const line = state.doc.lineAt(selection.main.head)
  const prefixLength = bulletPrefixLength(line.text)
  if (prefixLength === null) return false

  const prefix = line.text.slice(0, prefixLength)
  const transformedLines = lines.map((l, i) => {
    if (i === 0) return l
    if (l.trim() === '') return ''
    return prefix + l
  })
  const insertText = transformedLines.join('\n')

  view.dispatch({
    changes: {
      from: selection.main.from,
      to: selection.main.to,
      insert: insertText,
    },
    selection: {
      anchor: selection.main.from + insertText.length,
    },
  })
  return true
}

export const pasteIntoList = (view: EditorView, text: string): boolean => {
  if (!text) return false
  const { state } = view
  if (state.selection.ranges.length !== 1) return false
  const line = state.doc.lineAt(state.selection.main.head)
  if (!splitListItem(line.text)) return false
  if (isCodeBlockLine(state, line)) return false

  const lines = splitClipboardLines(text)
  if (lines.length === 0) return false
  const first = splitListItem(lines[0])
  // 1 行目がリスト項目なら、プレーンテキスト扱いでプレフィックスを足すと二重マーカーになる。
  // 整形できない形のときは既定の貼り付けに任せる
  if (first) return isListBlock(lines, first) && pasteListBlock(view, lines)
  return pastePlainLines(view, text)
}

export const listPasteHandler = EditorView.domEventHandlers({
  paste(event: ClipboardEvent, view: EditorView) {
    const text = event.clipboardData?.getData('text/plain')
    if (!text || !pasteIntoList(view, text)) return false
    event.preventDefault()
    return true
  },
})

// EMPTY_LIST_ITEM_REGEX と違い、マーカーだけでスペースの無い "-" / "2." も消す。引用の印は残す
const EMPTY_LIST_ITEM_ON_ENTER_REGEX = new RegExp(
  String.raw`^(${QUOTE})\s*(?:[-*+](?:\s+${CHECKBOX})?|\d+\.)\s*$`,
)
// 空の引用行。lang-markdown は空の ">" が 2 行続くまで引用を抜けないので、
// リストと同じく 1 回の Enter で抜けるよう最後の "> " だけを消す（"- > " や "> > " は外側を残す）
const EMPTY_BLOCKQUOTE_ON_ENTER_REGEX = /^((?:\s*(?:[-*+]|\d+\.)\s+)?(?:\s*>\s*)*?)(\s*>\s*)$/
const BULLET_PREFIX_REGEX = new RegExp(String.raw`^(${QUOTE}\s*[-*+]\s+(?:${CHECKBOX}\s+)?)`)
const LIST_PREFIX_REGEX = new RegExp(String.raw`^(\s*(?:[-*+]\s+(?:${CHECKBOX}\s+)?|\d+\.\s+))`)
const EMPTY_CHECKBOX_LINE_REGEX = new RegExp(String.raw`^(${QUOTE}\s*)([-*+]\s+)${CHECKBOX}\s*$`)
const CHECKBOX_BEFORE_CURSOR_REGEX = new RegExp(String.raw`^(\s*[-*+]\s+)(${CHECKBOX}\s?)$`)
const ORDERED_PREFIX_REGEX = new RegExp(String.raw`^(${QUOTE}\s*)(\d+)(\.\s+)`)

// lang-markdown の renumberList と同じく、連番が続いている間だけ後ろの兄弟項目を繰り下げる
const renumberFollowingItems = (
  state: EditorState,
  markerPos: number,
  number: number,
): { from: number; to: number; insert: string }[] => {
  let node = syntaxTree(state).resolveInner(markerPos, 1)
  while (node.name !== 'ListItem') {
    if (!node.parent) return []
    node = node.parent
  }

  const changes: { from: number; to: number; insert: string }[] = []
  let expected = number + 1
  for (let next = node.nextSibling; next; next = next.nextSibling) {
    if (next.name !== 'ListItem') continue
    const digits = /^\d+/.exec(state.doc.sliceString(next.from, next.to))?.[0]
    if (digits === undefined || Number(digits) !== expected) break
    changes.push({ from: next.from, to: next.from + digits.length, insert: String(expected + 1) })
    expected++
  }
  return changes
}

export const handleEnterKey = (view: EditorView): boolean => {
  if (view.composing) return false

  const { state } = view
  const { selection } = state
  const line = state.doc.lineAt(selection.main.head)
  if (isCodeBlockLine(state, line)) return false
  const lineText = line.text
  const cursorPos = selection.main.head - line.from

  const emptyListItemMatch = lineText.match(EMPTY_LIST_ITEM_ON_ENTER_REGEX)
  if (emptyListItemMatch && cursorPos === lineText.length) {
    const keepEnd = line.from + emptyListItemMatch[1].length
    view.dispatch({
      changes: { from: keepEnd, to: line.to, insert: '' },
      selection: { anchor: keepEnd },
    })
    return true
  }

  const emptyBlockquoteMatch = lineText.match(EMPTY_BLOCKQUOTE_ON_ENTER_REGEX)
  if (emptyBlockquoteMatch && cursorPos === lineText.length) {
    const outer = emptyBlockquoteMatch[1]
    const keepEnd = line.from + (/\S/.test(outer) ? outer.length : 0)
    view.dispatch({
      changes: { from: keepEnd, to: line.to, insert: '' },
      selection: { anchor: keepEnd },
    })
    return true
  }

  // lang-markdown の insertNewlineContinueMarkup は改行位置より前の空白を削るので、
  // 内容の先頭で Enter すると上に残る行が "  -" や "2." になる。末尾スペースを保ったまま分割する
  const bulletPrefixMatch = lineText.match(BULLET_PREFIX_REGEX)
  if (
    bulletPrefixMatch &&
    cursorPos === bulletPrefixMatch[1].length &&
    cursorPos < lineText.length
  ) {
    const insert = state.lineBreak + bulletPrefixMatch[1]
    const head = selection.main.head
    view.dispatch({
      changes: { from: head, insert },
      selection: { anchor: head + insert.length },
      scrollIntoView: true,
      userEvent: 'input',
    })
    return true
  }

  const orderedPrefixMatch = lineText.match(ORDERED_PREFIX_REGEX)
  if (
    orderedPrefixMatch &&
    cursorPos === orderedPrefixMatch[0].length &&
    cursorPos < lineText.length
  ) {
    const [, indent, digits, delimiter] = orderedPrefixMatch
    const number = Number(digits)
    const insert = state.lineBreak + indent + String(number + 1) + delimiter
    const head = selection.main.head
    view.dispatch({
      changes: [
        { from: head, insert },
        ...renumberFollowingItems(state, line.from + indent.length, number),
      ],
      selection: { anchor: head + insert.length },
      scrollIntoView: true,
      userEvent: 'input',
    })
    return true
  }

  return false
}

// プレフィックス直後に打ったスペースは "-  item" を作るだけで、消そうとすると
// smartBackspace がプレフィックスごと消してしまう。最初から入力を無視する
export const ignoreSpaceAfterListPrefix = EditorView.inputHandler.of((view, from, to, text) => {
  if (text !== ' ' || from !== to) return false
  const line = view.state.doc.lineAt(from)
  if (isCodeBlockLine(view.state, line)) return false
  const match = line.text.match(LIST_PREFIX_REGEX)
  return match !== null && from === line.from + match[1].length
})

type ListItemMatch = {
  /** 行頭の引用の印。無ければ空 */
  quote: string
  indent: string
  marker: string
  spacesAfterMarker: string
  rest: string
}

// 記号の判定は表示(matchListMarker)と同じ。行を作り直せるよう、前後の文字列も切り出す
const splitListItem = (lineText: string): ListItemMatch | null => {
  const m = matchListMarker(lineText)
  if (!m) return null
  const quoteEnd = m.offset - m.indent
  return {
    quote: lineText.slice(0, quoteEnd),
    indent: lineText.slice(quoteEnd, m.offset),
    marker: m.marker,
    spacesAfterMarker: lineText.slice(m.offset + m.marker.length, m.contentOffset),
    rest: lineText.slice(m.contentOffset),
  }
}

const buildListLine = (item: ListItemMatch, newIndent: string): string => {
  return item.quote + newIndent + item.marker + item.spacesAfterMarker + item.rest
}

const handleListIndent = (view: EditorView, direction: 'indent' | 'outdent'): boolean => {
  const { state } = view
  const { selection } = state
  const fromLine = state.doc.lineAt(selection.main.from)
  const toLine = state.doc.lineAt(selection.main.to)
  const isMultiLine = fromLine.number !== toLine.number

  if (isMultiLine) {
    const changes: { from: number; to: number; insert: string }[] = []
    const deltas: number[] = []

    for (let lineNum = fromLine.number; lineNum <= toLine.number; lineNum++) {
      const line = state.doc.line(lineNum)
      const item = isCodeBlockLine(state, line) ? null : splitListItem(line.text)

      if (item) {
        if (direction === 'indent') {
          changes.push({
            from: line.from,
            to: line.to,
            insert: buildListLine(item, item.indent + '  '),
          })
          deltas.push(2)
        } else if (item.indent.length >= 2) {
          changes.push({
            from: line.from,
            to: line.to,
            insert: buildListLine(item, item.indent.slice(2)),
          })
          deltas.push(-2)
        } else {
          deltas.push(0)
        }
      } else {
        deltas.push(0)
      }
    }

    if (changes.length > 0) {
      const firstDelta = deltas[0]
      const totalDelta = deltas.reduce((sum, d) => sum + d, 0)
      const newFrom = Math.max(fromLine.from, selection.main.from + firstDelta)
      const newTo = selection.main.to + totalDelta

      view.dispatch({
        changes,
        selection: { anchor: newFrom, head: newTo },
        userEvent: 'input.indent',
      })
      view.focus()
      return true
    }
    return false
  }

  const line = fromLine
  if (isCodeBlockLine(state, line)) return false
  const cursorPos = selection.main.head - line.from

  if (direction === 'indent') {
    const emptyCheckboxMatch = line.text.match(EMPTY_CHECKBOX_LINE_REGEX)
    if (emptyCheckboxMatch && cursorPos === line.text.length) {
      const newLine = emptyCheckboxMatch[1] + '  ' + emptyCheckboxMatch[2]
      view.dispatch({
        changes: { from: line.from, to: line.to, insert: newLine },
        selection: { anchor: line.from + newLine.length },
        userEvent: 'input.indent',
      })
      view.focus()
      return true
    }
  }

  const item = splitListItem(line.text)
  if (!item) return false

  if (direction === 'outdent' && item.indent.length < 2) return false

  const delta = direction === 'indent' ? 2 : -2
  const newIndent = direction === 'indent' ? item.indent + '  ' : item.indent.slice(2)
  const newLine = buildListLine(item, newIndent)

  const markerStart = item.quote.length + item.indent.length
  const cursorRelativeToMarkerStart = cursorPos - markerStart
  let newCursorPos: number

  if (cursorRelativeToMarkerStart <= 0) {
    newCursorPos = line.from + Math.max(0, cursorPos + delta)
  } else if (item.rest.trim() === '') {
    newCursorPos =
      line.from +
      item.quote.length +
      newIndent.length +
      item.marker.length +
      item.spacesAfterMarker.length
  } else {
    newCursorPos = line.from + item.quote.length + newIndent.length + cursorRelativeToMarkerStart
  }

  view.dispatch({
    changes: { from: line.from, to: line.to, insert: newLine },
    selection: { anchor: newCursorPos, head: newCursorPos },
    userEvent: 'input.indent',
  })
  view.focus()
  return true
}

export const smartLineStart = (view: EditorView): boolean => {
  const { state } = view
  const { selection } = state
  const line = state.doc.lineAt(selection.main.head)
  if (isCodeBlockLine(state, line)) return false
  const lineText = line.text

  const listPrefixMatch = lineText.match(LIST_PREFIX_REGEX)
  if (!listPrefixMatch) return false

  const contentStart = line.from + listPrefixMatch[1].length
  if (selection.main.head === contentStart) {
    view.dispatch({ selection: { anchor: line.from } })
  } else {
    view.dispatch({ selection: { anchor: contentStart } })
  }
  return true
}

const findCodeBlockRange = (
  state: EditorState,
  lineNumber: number,
): { from: number; to: number } | null => {
  const doc = state.doc
  const line = doc.line(lineNumber)
  const fence = fencedCodeAt(syntaxTree(state), line.from + getLineIndent(line.text))
  if (!fence) return null
  const content = codeBlockContentLines(
    'FencedCode',
    doc.lineAt(fence.from).number,
    doc.lineAt(fence.to).number,
    fence.closed,
  )
  if (!content) return null
  return { from: doc.line(content.first).from, to: doc.line(content.last).to }
}

const findInlineCode = (state: EditorState, pos: number): { from: number; to: number } | null => {
  for (let node = syntaxTree(state).resolveInner(pos, 1); ; node = node.parent) {
    if (node.name === 'InlineCode') {
      const marks = node.getChildren('CodeMark')
      if (marks.length < 2) return null
      return { from: marks[0].to, to: marks[marks.length - 1].from }
    }
    if (!node.parent) return null
  }
}

export const smartSelectLine = (view: EditorView): boolean => {
  const { state } = view
  const { selection } = state
  const head = selection.main.head
  const line = state.doc.lineAt(head)
  const lineText = line.text
  const sel = selection.main

  const codeBlockRange = findCodeBlockRange(state, line.number)
  if (codeBlockRange) {
    const { from, to } = codeBlockRange
    if (sel.from === from && sel.to === to) {
      return true
    }
    view.dispatch({ selection: { anchor: from, head: to } })
    return true
  }

  if (sel.from === line.from && sel.to === line.to) {
    return true
  }

  const inlineCode = findInlineCode(state, head)
  if (inlineCode) {
    const { from: contentFrom, to: contentTo } = inlineCode
    if (sel.from === contentFrom && sel.to === contentTo) {
      view.dispatch({ selection: { anchor: line.from, head: line.to } })
      return true
    }
    view.dispatch({ selection: { anchor: contentFrom, head: contentTo } })
    return true
  }

  const listPrefixMatch = isCodeBlockLine(state, line) ? null : lineText.match(LIST_PREFIX_REGEX)
  if (listPrefixMatch) {
    const contentStart = line.from + listPrefixMatch[1].length
    const contentEnd = line.to
    if (sel.from === contentStart && sel.to === contentEnd) {
      view.dispatch({ selection: { anchor: line.from, head: line.to } })
    } else {
      view.dispatch({ selection: { anchor: contentStart, head: contentEnd } })
    }
    return true
  }

  view.dispatch({ selection: { anchor: line.from, head: line.to } })
  return true
}

const INLINE_CONSTRUCT_NAMES = new Set([
  'InlineCode',
  'Link',
  'Image',
  'Emphasis',
  'StrongEmphasis',
  'Strikethrough',
  'Highlight',
])

export const clearListItemBody = (view: EditorView): boolean => {
  const { state } = view
  const { selection } = state
  const head = selection.main.head
  const line = state.doc.lineAt(head)
  if (isCodeBlockLine(state, line)) return false
  const lineText = line.text

  const listPrefixMatch = lineText.match(LIST_PREFIX_REGEX)
  if (!listPrefixMatch) return false

  const prefixEnd = line.from + listPrefixMatch[1].length
  if (head <= prefixEnd) return false

  const tree = syntaxTree(state)
  type Span = { from: number; to: number }
  // TypeScript narrows `let` bindings assigned inside the iterate callback to
  // `never` afterwards; object properties keep their declared type.
  const found: { atCursor: Span | null; beforeCursor: Span | null } = {
    atCursor: null,
    beforeCursor: null,
  }

  tree.iterate({
    from: prefixEnd,
    to: head,
    enter(node) {
      if (INLINE_CONSTRUCT_NAMES.has(node.name)) {
        if (node.to === head) {
          found.atCursor = { from: node.from, to: node.to }
        } else if (node.to < head) {
          if (!found.beforeCursor || node.to > found.beforeCursor.to) {
            found.beforeCursor = { from: node.from, to: node.to }
          }
          return false
        }
        // node.to > head: cursor is inside this construct, continue to children
        // to find a more specific inner construct
      }
    },
  })

  let deleteFrom: number
  if (found.atCursor) {
    deleteFrom = found.atCursor.from
  } else if (found.beforeCursor) {
    deleteFrom = found.beforeCursor.to
  } else {
    deleteFrom = prefixEnd
  }

  deleteFrom = Math.max(deleteFrom, prefixEnd)

  view.dispatch({
    changes: { from: deleteFrom, to: head },
    selection: { anchor: deleteFrom },
  })
  return true
}

export const deleteListItem = (view: EditorView): boolean => {
  const { state } = view
  const { selection } = state
  const line = state.doc.lineAt(selection.main.head)
  if (isCodeBlockLine(state, line)) return false
  const lineText = line.text

  const listPrefixMatch = lineText.match(/^(\s*)([-*+]|\d+\.)(\s+)/)
  if (!listPrefixMatch) return false

  if (line.number === 1) {
    view.dispatch({
      changes: { from: line.from, to: Math.min(line.to + 1, state.doc.length) },
      selection: { anchor: line.from },
    })
  } else {
    const prevLine = state.doc.line(line.number - 1)
    view.dispatch({
      changes: { from: prevLine.to, to: line.to },
      selection: { anchor: prevLine.to },
    })
  }
  return true
}

export const smartBackspace = (view: EditorView): boolean => {
  const { state } = view
  const { selection } = state

  if (!selection.main.empty) return false

  const head = selection.main.head
  const line = state.doc.lineAt(head)
  if (isCodeBlockLine(state, line)) return false
  const textBeforeCursor = line.text.slice(0, head - line.from)

  // List + blockquote: "- > ", "  - > " → delete only "> " part, keep list prefix
  const listBlockquoteMatch = textBeforeCursor.match(/^(\s*(?:[-*+]|\d+\.)\s+)(>\s?)$/)
  if (listBlockquoteMatch) {
    const keepEnd = line.from + listBlockquoteMatch[1].length
    view.dispatch({
      changes: { from: keepEnd, to: head },
      selection: { anchor: keepEnd },
    })
    return true
  }

  // List prefix with checkbox: "- [ ] ", "  - [x] " → delete checkbox, keep list prefix
  const checkboxPrefixMatch = textBeforeCursor.match(CHECKBOX_BEFORE_CURSOR_REGEX)
  if (checkboxPrefixMatch && matchCheckbox(line.text)) {
    const keepEnd = line.from + checkboxPrefixMatch[1].length
    view.dispatch({
      changes: { from: keepEnd, to: head },
      selection: { anchor: keepEnd },
    })
    return true
  }

  // List prefix (without checkbox): "  - ", "- ", etc.
  // Blockquote continuation: "  > ", "> "
  const prefixMatch = textBeforeCursor.match(/^(\s*(?:[-*+]|\d+\.)\s+)$|^(\s*>\s?)$/)
  if (prefixMatch) {
    if (line.number > 1) {
      const prevLine = state.doc.line(line.number - 1)
      view.dispatch({
        changes: { from: prevLine.to, to: head },
        selection: { anchor: prevLine.to },
      })
    } else {
      view.dispatch({
        changes: { from: line.from, to: head },
        selection: { anchor: line.from },
      })
    }
    return true
  }

  return false
}

export const handleShiftTab = (view: EditorView): boolean => handleListIndent(view, 'outdent')

export const handleTab = (view: EditorView): boolean => handleListIndent(view, 'indent')
