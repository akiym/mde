import type { Deco, DecorationSource } from './model.ts'

import { codeBlockContentLines, forEachCodeBlock } from './codeFence.ts'

export const codeFenceBackgroundSource: DecorationSource = ({ doc, tree }) => {
  const decos: Deco[] = []
  forEachCodeBlock(tree, doc, (kind, startLine, endLine, closed) => {
    const content = codeBlockContentLines(kind, startLine, endLine, closed)
    if (!content) return
    for (let i = content.first; i <= content.last; i++) {
      decos.push({ kind: 'line', line: i, class: 'cm-code-fence-line' })
    }
  })
  return decos
}
