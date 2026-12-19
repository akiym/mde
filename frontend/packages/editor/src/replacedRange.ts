/**
 * before を after にする 1 つの置き換え。前後の共通部分を除いた、変わった範囲だけを返す。
 * 同じ文字列なら空の範囲への空の挿入になる
 */
export function replacedRange(
  before: string,
  after: string,
): { from: number; to: number; insert: string } {
  const limit = Math.min(before.length, after.length)
  let prefix = 0
  while (prefix < limit && before.charCodeAt(prefix) === after.charCodeAt(prefix)) prefix++
  let suffix = 0
  while (
    suffix < limit - prefix &&
    before.charCodeAt(before.length - 1 - suffix) === after.charCodeAt(after.length - 1 - suffix)
  ) {
    suffix++
  }
  return {
    from: prefix,
    to: before.length - suffix,
    insert: after.slice(prefix, after.length - suffix),
  }
}

// 行数の積がこれを超える差分は 1 つの置き換えで済ませる。表は積に比例して大きくなる
const MAX_LCS_CELLS = 4_000_000

const splitLines = (text: string): string[] => text.match(/[^\n]*\n|[^\n]+/g) ?? []

/**
 * before を after にする置き換えの列。変わっていない行をまたがないように分けるので、
 * 離れた複数箇所が書き換わっても、間にあるカーソルや畳みは位置の写像で残る。
 * 位置はすべて before のもので、昇順に並び、重ならない
 */
export function replacedRanges(
  before: string,
  after: string,
): { from: number; to: number; insert: string }[] {
  const outer = replacedRange(before, after)
  if (outer.from === outer.to && outer.insert === '') return []

  const a = splitLines(before.slice(outer.from, outer.to))
  const b = splitLines(outer.insert)
  const rows = a.length + 1
  const cols = b.length + 1
  if (a.length < 2 || b.length < 2 || rows * cols > MAX_LCS_CELLS) return [outer]

  // lcs[i * cols + j] は a[i..] と b[j..] の最長共通部分列の長さ
  const lcs = new Uint32Array(rows * cols)
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      lcs[i * cols + j] =
        a[i] === b[j]
          ? lcs[(i + 1) * cols + j + 1] + 1
          : Math.max(lcs[(i + 1) * cols + j], lcs[i * cols + j + 1])
    }
  }

  const changes: { from: number; to: number; insert: string }[] = []
  let pos = outer.from
  let from = pos
  let insert = ''
  const flush = () => {
    if (from !== pos || insert !== '') changes.push({ from, to: pos, insert })
    insert = ''
  }
  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      flush()
      pos += a[i].length
      from = pos
      i++
      j++
    } else if (
      j === b.length ||
      (i < a.length && lcs[(i + 1) * cols + j] >= lcs[i * cols + j + 1])
    ) {
      pos += a[i].length
      i++
    } else {
      insert += b[j]
      j++
    }
  }
  flush()
  return changes
}
