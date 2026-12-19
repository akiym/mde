import type { Text } from '@codemirror/state'
import type { SyntaxNodeRef } from '@lezer/common'

import type { Deco, DecorationSource } from './model.ts'

import { cursorOnLine, cursorOverlaps } from './model.ts'

const headingLineClasses: Record<string, string> = {
  ATXHeading1: 'cm-heading-1',
  ATXHeading2: 'cm-heading-2',
  ATXHeading3: 'cm-heading-3',
  SetextHeading1: 'cm-heading-1',
  SetextHeading2: 'cm-heading-2',
}

const ATX_HEADING = /^ATXHeading([1-6])$/

/** リストの記号と同じ行から始まる ATX 見出しのレベル。そうでなければ null */
function listHeadingLevel(node: SyntaxNodeRef, doc: Text): number | null {
  const level = ATX_HEADING.exec(node.name)?.[1]
  if (!level) return null
  const item = node.node.parent
  if (item?.name !== 'ListItem') return null
  if (doc.lineAt(item.from).number !== doc.lineAt(node.from).number) return null
  return Number(level)
}

export const headingSource: DecorationSource = ({ doc, tree, cursor }) => {
  const decos: Deco[] = []
  tree.iterate({
    enter(node) {
      const listLevel = listHeadingLevel(node, doc)
      if (listLevel !== null) {
        // リストの中では記号を兄弟の項目と揃えたいので、行の罫線は付けず文字の大きさと色だけを変える。
        // 大きさは行クラス越しに決まるので、カーソル行でも外さない(外すと行の高さが動く)
        decos.push({
          kind: 'line',
          line: doc.lineAt(node.from).number,
          class: `cm-list-heading cm-list-heading-${listLevel}`,
        })
        return
      }
      const cls = headingLineClasses[node.name]
      if (cls) {
        const first = doc.lineAt(node.from).number
        // setext は本文が複数行になりうる。最後の行は下線（=== / ---）なので本文から除く
        const last = node.name.startsWith('Setext') ? doc.lineAt(node.to).number - 1 : first
        if (cursorOverlaps(cursor, first, last)) return
        for (let line = first; line <= last; line++) {
          decos.push({ kind: 'line', line, class: cls })
        }
      } else if (node.name === 'HeaderMark') {
        const line = doc.lineAt(node.from)
        // setext の下線（=== / ---）は見出しのトークンを継承して大きくなるので、
        // カーソル行で現れたときに行が高くならないよう、文字サイズを戻す行クラスを付ける
        if (node.node.parent?.name.startsWith('SetextHeading')) {
          decos.push({ kind: 'line', line: line.number, class: 'cm-setext-underline' })
        }
        if (cursorOnLine(cursor, line.number)) return
        let end = node.to
        if (end < line.to && /[ \t]/.test(doc.sliceString(end, end + 1))) end++
        decos.push({ kind: 'replace', from: node.from, to: end })
      }
    },
  })
  return decos
}
