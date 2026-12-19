/** styles.css の .cm-content の tab-size */
const TAB_SIZE = 4
/** 引用の罫線の span の幅(ch)。styles.css の .cm-blockquote-border と合わせる */
export const QUOTE_BORDER_WIDTH = 2

/** 行頭の引用の印(`>` と、あれば続く空白 1 つ)の並び。CommonMark が引用の中身の前から剥がす部分 */
export const QUOTE_PREFIX_PATTERN = String.raw`(?:[ \t]*>[ ]?)*`

const quotePrefixRegex = new RegExp(`^${QUOTE_PREFIX_PATTERN}`)
const quoteMarkRegex = /[ \t]*>[ ]?/y

/** widget に置き換わる範囲(行頭からのオフセット)と、widget の表示幅(ch) */
export interface ReplacedRange {
  from: number
  to: number
  width: number
}

/** 行頭の引用の印の長さ */
export const quotePrefixLength = (text: string): number => quotePrefixRegex.exec(text)![0].length

/** 行頭の引用の印のうち、blockquote.ts が罫線に置き換える範囲(`>` と続く空白 1 つ) */
export function quoteBorderRanges(text: string): ReplacedRange[] {
  const ranges: ReplacedRange[] = []
  quoteMarkRegex.lastIndex = 0
  for (let m = quoteMarkRegex.exec(text); m; m = quoteMarkRegex.exec(text)) {
    const to = m.index + m[0].length
    ranges.push({ from: to - (m[0].endsWith(' ') ? 2 : 1), to, width: QUOTE_BORDER_WIDTH })
  }
  return ranges
}

/**
 * 行頭から pos までの表示幅(ch)。折り返した行がここから始まるように、行のぶら下げインデントにする。
 * replaced は widget に置き換わる範囲で、文字数によらず widget の幅で数える。それ以外にあるのは
 * 字下げの空白とリスト記号だけなので、タブ以外は 1 文字 1ch で数える
 */
export function visualColumn(
  text: string,
  pos: number,
  replaced: readonly ReplacedRange[] = [],
): number {
  let col = 0
  let i = 0
  const advance = (to: number) => {
    for (; i < to; i++) {
      col = text[i] === '\t' ? (Math.floor(col / TAB_SIZE) + 1) * TAB_SIZE : col + 1
    }
  }
  for (const { from, to, width } of replaced) {
    if (from > pos) break
    advance(from)
    col += width
    i = to
  }
  advance(pos)
  return col
}
