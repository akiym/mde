import type { Tree } from '@lezer/common'

import { type Line, Text } from '@codemirror/state'

import type { Deco, DecorationSource, Widget } from './model.ts'

import { h, raw } from './h.ts'
import { QUOTE_PREFIX_PATTERN } from './hangingIndent.ts'
import { listItemLines } from './listLines.ts'
import { cursorOnLine } from './model.ts'
import { parseMarkdown } from './parser.ts'

/** チェックボックスの `[ ]` の中に書ける文字(正規表現の文字クラス)。editor のリスト編集の正規表現もこれから組み立てる */
export const CHECKBOX_CHAR_CLASS = String.raw`[ xX\-?!]`

// 引用の中のリストも見る(bulletList.ts の matchListMarker と同じ)
const CHECKBOX_LINE_RE = new RegExp(
  String.raw`^(${QUOTE_PREFIX_PATTERN})(\s*)([-*+]\s+)\[(${CHECKBOX_CHAR_CLASS})\](?=\s|$)`,
)

export type CheckboxState = 'unchecked' | 'checked' | 'skipped' | 'todo' | 'warning'

const charToCheckboxState = (char: string): CheckboxState => {
  if (char === '-') return 'skipped'
  if (char.toLowerCase() === 'x') return 'checked'
  if (char === '?') return 'todo'
  if (char === '!') return 'warning'
  return 'unchecked'
}

export interface CheckboxMatch {
  /** 引用の印を剥がした後の字下げの長さ */
  indent: number
  /** 行頭から `[` までの長さ */
  offset: number
  state: CheckboxState
}

/** `- [x] …` の形の行ならチェックボックスの位置と状態を返す */
export const matchCheckbox = (lineText: string): CheckboxMatch | null => {
  const m = CHECKBOX_LINE_RE.exec(lineText)
  if (!m) return null
  return {
    indent: m[2]!.length,
    offset: m[1]!.length + m[2]!.length + m[3]!.length,
    state: charToCheckboxState(m[4]!),
  }
}

export const nextCheckboxValue = (state: CheckboxState): string | null => {
  if (state === 'unchecked') return '[x]'
  if (state === 'checked') return '[-]'
  if (state === 'skipped') return '[ ]'
  return null
}

const TODO_SVG =
  '<svg viewBox="1 1 22 22" width="1em" height="1em"><circle cx="12" cy="12" r="10" fill="currentColor"/><path d="M12,18a1.2,1.2,0,1,1,1.2-1.2A1.2,1.2,0,0,1,12,18Z" fill="white"/><path d="M12,14.5a1,1,0,0,1-1-1v-.5a2.8,2.8,0,0,1,1.9-2.5A1.8,1.8,0,0,0,14,9a1.8,1.8,0,0,0-2-1.5c-1,0-2,.4-2,1.5a1,1,0,0,1-2,0c0-2,1.8-3.5,4-3.5s4,1.5,4,3.5a3.6,3.6,0,0,1-2.4,3.4c-.5.2-.6.3-.6.6v.5a1,1,0,0,1-1,1Z" fill="white"/></svg>'
const WARNING_SVG =
  '<svg viewBox="0.5 2.5 23 21" width="1em" height="1em"><path d="M22.2,17.5L14.6,3.7a3,3,0,0,0-5.2,0L1.8,17.5A3,3,0,0,0,4.4,22H19.6a3,3,0,0,0,2.6-4.5Z" fill="currentColor"/><path d="M12,18a1.2,1.2,0,1,1,1.2-1.2A1.2,1.2,0,0,1,12,18Z" fill="black"/><rect x="11" y="8" width="2" height="6" rx="1" fill="black"/></svg>'

export class CheckboxWidget implements Widget {
  readonly key: string
  constructor(
    readonly checkState: CheckboxState,
    readonly pos: number,
  ) {
    this.key = `checkbox:${checkState}:${pos}`
  }
  render() {
    const wrapperStyle =
      'display: inline-flex; align-items: center; justify-content: center; vertical-align: middle; position: relative;'
    if (this.checkState === 'todo' || this.checkState === 'warning') {
      return h(
        'span',
        { class: 'cm-markdown-checkbox-wrapper', style: wrapperStyle },
        h(
          'span',
          {
            class: `cm-markdown-checkbox-icon cm-markdown-checkbox-${this.checkState}`,
            style: 'display: inline-flex; align-items: center; width: 1em; height: 1em;',
          },
          raw(this.checkState === 'todo' ? TODO_SVG : WARNING_SVG),
        ),
      )
    }
    return h(
      'span',
      { class: 'cm-markdown-checkbox-wrapper', style: wrapperStyle },
      h('input', {
        type: 'checkbox',
        class:
          this.checkState === 'skipped'
            ? 'cm-markdown-checkbox cm-markdown-checkbox-skipped'
            : 'cm-markdown-checkbox',
        checked: this.checkState === 'checked',
        'data-indeterminate': this.checkState === 'skipped' ? '' : undefined,
        style: 'cursor: pointer; margin: 0; padding: 0; display: block;',
      }),
    )
  }
  ignoreEvent(e: Event) {
    return e.type === 'mousedown' || e.type === 'click'
  }
}

/** パーサがリスト項目と認めた行のうち、チェックボックスのある行。描画と集計で同じ行を対象にする */
function checkboxLines(doc: Text, tree: Tree): { line: Line; match: CheckboxMatch }[] {
  const listLines = listItemLines(tree, doc)
  const found: { line: Line; match: CheckboxMatch }[] = []
  for (let n = 1; n <= doc.lines; n++) {
    if (!listLines.has(n)) continue
    const line = doc.line(n)
    const match = matchCheckbox(line.text)
    if (match) found.push({ line, match })
  }
  return found
}

export const checkboxSource: DecorationSource = ({ doc, tree, cursor }) => {
  const decos: Deco[] = []
  for (const { line, match } of checkboxLines(doc, tree)) {
    if (cursorOnLine(cursor, line.number)) continue
    const from = line.from + match.offset
    decos.push({
      kind: 'replace',
      from,
      to: from + 3,
      widget: new CheckboxWidget(match.state, from),
    })
  }
  return decos
}

/** [-] は済みとして checked に含める。tree を渡すと再パースしない */
export const countCheckboxes = (
  source: Text | string,
  tree?: Tree,
): { total: number; checked: number; todo: number; warning: number } => {
  const doc = typeof source === 'string' ? Text.of(source.split('\n')) : source
  let total = 0
  let checked = 0
  let todo = 0
  let warning = 0
  for (const { match } of checkboxLines(doc, tree ?? parseMarkdown(doc))) {
    total++
    if (match.state === 'checked' || match.state === 'skipped') checked++
    else if (match.state === 'todo') todo++
    else if (match.state === 'warning') warning++
  }
  return { total, checked, todo, warning }
}
