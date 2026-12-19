import { isThematicBreak } from '@akiym/mde-markdown'

export const getLineIndent = (lineText: string): number =>
  lineText.length - lineText.trimStart().length

const QUOTE_MARK = /[ \t]*>[ ]?/y

/** 行頭に並ぶ引用の印(`>` と続く空白 1 つ)を max 個まで数え、その終わりの位置と個数を返す */
function skipQuoteMarks(text: string, max: number): { end: number; count: number } {
  let end = 0
  let count = 0
  while (count < max) {
    QUOTE_MARK.lastIndex = end
    const m = QUOTE_MARK.exec(text)
    if (!m) break
    end += m[0].length
    count++
  }
  return { end, count }
}

/** 行頭の引用の印の数 */
export const quoteDepth = (text: string): number => skipQuoteMarks(text, Infinity).count

/**
 * 引用の印を depth 個まで剥がした後の字下げ。引用の中のリストの字下げ(matchListMarker の indent)は
 * 印の後ろから数えるので、ほかの行の字下げをそれと比べるときに使う
 */
export const indentInsideQuotes = (text: string, depth: number): number =>
  getLineIndent(text.slice(skipQuoteMarks(text, depth).end))

/** 順序なしリストの記号と後ろの空白の長さ。順序なしリストの行でなければ null(`- - -` は水平線) */
export const bulletPrefixLength = (text: string): number | null =>
  isThematicBreak(text) ? null : (/^\s*[-*+]\s+/.exec(text)?.[0].length ?? null)

export const isBulletLine = (text: string): boolean => bulletPrefixLength(text) !== null

export const adjustBlockIndent = (text: string, delta: number): string => {
  if (delta === 0) return text
  return text
    .split('\n')
    .map((line) => {
      if (delta > 0) return ' '.repeat(delta) + line
      const remove = Math.min(-delta, getLineIndent(line))
      return line.substring(remove)
    })
    .join('\n')
}
