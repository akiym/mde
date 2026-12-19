export type Alignment = 'left' | 'center' | 'right'

const CELL_SPLIT = /(?<!\\)\|/

export function parseTableCells(line: string): string[] {
  const trimmed = line.trim()
  if (!trimmed.startsWith('|')) return []
  const closed = trimmed.endsWith('|') && !trimmed.endsWith('\\|')
  const stripped = closed ? trimmed.slice(1, -1) : trimmed.slice(1)
  return stripped.split(CELL_SPLIT).map((cell) => cell.trim().replace(/\\\|/g, '|'))
}

export function isSeparatorLine(line: string): boolean {
  const cells = parseTableCells(line)
  if (cells.length === 0) return false
  return cells.every((cell) => /^:?-+:?$/.test(cell))
}

/** 表の行か。GFM と同じく、行頭の字下げは空白とタブだけ(全角空白などで字下げした行は表の行ではない) */
export const isTableRow = (line: string): boolean => /^[ \t]*\|/.test(line)

/** 表の始まり(見出し行と区切り行)か。GFM と同じく、見出し行と区切り行の列数が違えば表ではない */
export function isTableStart(header: string, separator: string): boolean {
  return (
    isTableRow(header) &&
    isTableRow(separator) &&
    isSeparatorLine(separator) &&
    parseTableCells(header).length === parseTableCells(separator).length
  )
}

export function getAlignments(line: string): Alignment[] {
  return parseTableCells(line).map((cell) => {
    if (cell.startsWith(':') && cell.endsWith(':')) return 'center'
    if (cell.endsWith(':')) return 'right'
    return 'left'
  })
}
