import type { Deco, DecorationSource } from './model.ts'

import { visualColumn } from './hangingIndent.ts'

const leadingWhitespace = /^[ \t]+/

/**
 * 先頭の空白で字下げした行(リスト項目の継続行、字下げした段落やコード)は、折り返した行も
 * 同じ桁から始まるようにぶら下げインデントにする。引用の罫線やリスト記号の分は
 * blockquote.ts / bulletList.ts が同じ仕組みで付け、styles.css が大きいほうを採る
 */
export const indentSource: DecorationSource = ({ doc }) => {
  const decos: Deco[] = []
  for (let n = 1; n <= doc.lines; n++) {
    const { text } = doc.line(n)
    const m = leadingWhitespace.exec(text)
    if (!m || m[0].length === text.length) continue
    decos.push({
      kind: 'line',
      line: n,
      class: 'cm-indent-line',
      attrs: { style: `--mde-indent: ${visualColumn(text, m[0].length)}ch` },
    })
  }
  return decos
}
