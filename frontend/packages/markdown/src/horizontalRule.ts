import type { Deco, DecorationSource, Widget } from './model.ts'

import { blockquoteBorder, enclosingQuotes } from './blockquote.ts'
import { h } from './h.ts'
import { cursorOnLine, cursorOverlaps } from './model.ts'

const rule = () => h('hr', { class: 'cm-horizontal-rule' })

/**
 * 水平線は行ごと置き換えるので、引用の中では引用の > の罫線がこの行だけ途切れる。
 * 引用の前の字下げ(リスト項目の中の引用など)と、引用の深さだけの罫線を widget の中に並べ、
 * 残りの幅に線を引く。字下げは同じ文字で入れて、ほかの行の罫線と桁を揃える
 */
function horizontalRuleWidget(quoteDepth: number, indent: string): Widget {
  if (quoteDepth === 0) return { key: 'hr', render: rule }
  return {
    key: `hr:${quoteDepth}:${indent}`,
    render: () =>
      h(
        'span',
        { class: 'cm-horizontal-rule-quoted' },
        ...(indent ? [h('span', { class: 'cm-horizontal-rule-indent' }, indent)] : []),
        ...Array.from({ length: quoteDepth }, blockquoteBorder),
        rule(),
      ),
  }
}

export const horizontalRuleSource: DecorationSource = ({ doc, tree, cursor }) => {
  const decos: Deco[] = []
  tree.iterate({
    enter(node) {
      if (node.name !== 'HorizontalRule') return
      const line = doc.lineAt(node.from)
      if (cursorOnLine(cursor, line.number)) return
      const { innermost, depth } = enclosingQuotes(node.node)
      // カーソルのある引用は > を生のまま見せる(blockquoteSource)ので、その中の水平線も生のまま残す
      if (
        innermost &&
        cursorOverlaps(cursor, doc.lineAt(innermost.from).number, doc.lineAt(innermost.to).number)
      ) {
        return
      }
      const indent = depth > 0 ? /^[ \t]*/.exec(line.text)![0] : ''
      decos.push({
        kind: 'replace',
        from: line.from,
        to: line.to,
        widget: horizontalRuleWidget(depth, indent),
      })
    },
  })
  return decos
}
