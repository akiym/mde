import type { Deco, DecorationSource } from './model.ts'

import { collectCodeBlockLines } from './codeFence.ts'
import { cursorOnLine } from './model.ts'

export const whitespaceSource: DecorationSource = ({ doc, tree, cursor }) => {
  const decos: Deco[] = []
  const text = doc.toString()
  for (let i = text.indexOf('\t'); i !== -1; i = text.indexOf('\t', i + 1)) {
    decos.push({ kind: 'mark', from: i, to: i + 1, class: 'cm-whitespace-tab' })
  }

  const codeBlockLines = collectCodeBlockLines(tree, doc)
  for (let n = 1; n <= doc.lines; n++) {
    if (cursorOnLine(cursor, n)) continue
    const line = doc.line(n)
    const trailing = /( +)$/.exec(line.text)
    if (!trailing) continue
    const count = trailing[1].length
    const start = line.to - count
    // コードブロックの中では行末スペースは改行にならない
    const isBreak = count >= 2 && !codeBlockLines.has(n)
    const cls = isBreak ? 'cm-whitespace-markdown-break' : 'cm-whitespace-trailing'
    // break-spaces は空白の後ろで折り返せるので、並びを 1 つの mark で包んで途中で割れないようにする
    decos.push({ kind: 'mark', from: start, to: line.to, class: 'cm-whitespace-run' })
    for (let i = 0; i < count; i++) {
      decos.push({ kind: 'mark', from: start + i, to: start + i + 1, class: cls })
    }
  }
  return decos
}
