import type { Text } from '@codemirror/state'
import type { Tree } from '@lezer/common'

import { QUOTE_PREFIX_PATTERN } from './hangingIndent.ts'

const containerPrefixRegex = new RegExp(String.raw`^${QUOTE_PREFIX_PATTERN}[ \t]*$`)

/**
 * 記号の前が引用の印と空白だけの行。リストの中の引用の中のリスト(`- > - a`)は正規表現で
 * 記号の位置を決められないので対象にしない
 */
export const startsListItem = (doc: Text, markFrom: number): boolean => {
  const line = doc.lineAt(markFrom)
  return containerPrefixRegex.test(doc.sliceString(line.from, markFrom))
}

/**
 * リスト項目の始まる行。段落の継続行や段落を割り込めない番号付きの行は正規表現では
 * 見分けられないのでパーサで決める(コードの中の言語の木は overlay として載るので iterate は入らない)
 */
export function listItemLines(tree: Tree, doc: Text): Set<number> {
  const lines = new Set<number>()
  tree.iterate({
    enter(node) {
      if (node.name !== 'ListMark') return
      if (startsListItem(doc, node.from)) lines.add(doc.lineAt(node.from).number)
    },
  })
  return lines
}
