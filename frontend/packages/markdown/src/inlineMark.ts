import type { Deco, DecorationSource } from './model.ts'

import { cursorOverlaps } from './model.ts'

const markNames: Record<string, string> = {
  InlineCode: 'CodeMark',
  Emphasis: 'EmphasisMark',
  StrongEmphasis: 'EmphasisMark',
  Strikethrough: 'StrikethroughMark',
  Highlight: 'HighlightMark',
}

export const inlineMarkSource: DecorationSource = ({ doc, tree, cursor }) => {
  const decos: Deco[] = []

  tree.iterate({
    enter(node) {
      const markName = markNames[node.name]
      if (!markName) return

      const startLine = doc.lineAt(node.from).number
      const endLine = doc.lineAt(node.to).number
      const cursorInRange = cursorOverlaps(cursor, startLine, endLine)

      const cur = node.node.cursor()
      if (!cur.firstChild()) return

      if (node.name === 'InlineCode') {
        const contentFrom = cur.to
        if (!cursorInRange) {
          decos.push({ kind: 'replace', from: cur.from, to: cur.to })
        }
        let contentTo = node.to
        while (cur.nextSibling()) {
          if (cur.name === 'CodeMark') {
            contentTo = cur.from
            if (!cursorInRange) {
              decos.push({ kind: 'replace', from: cur.from, to: cur.to })
            }
          }
        }
        if (contentFrom < contentTo) {
          decos.push({
            kind: 'mark',
            from: contentFrom,
            to: contentTo,
            class: cursorInRange ? 'cm-inline-code cm-inline-code-raw' : 'cm-inline-code',
          })
        }
      } else if (!cursorInRange) {
        do {
          if (cur.name === markName) {
            decos.push({ kind: 'replace', from: cur.from, to: cur.to })
          }
        } while (cur.nextSibling())
      }
    },
  })

  return decos
}
