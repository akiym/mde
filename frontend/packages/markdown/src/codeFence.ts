import type { Text } from '@codemirror/state'
import type { SyntaxNode, Tree } from '@lezer/common'

/** FrontMatter は文書の先頭の --- で囲んだ YAML。中身をコードと同じく本文として扱わない */
export type CodeBlockKind = 'FencedCode' | 'CodeBlock' | 'FrontMatter'

const CODE_BLOCK_KINDS = new Set<string>(['FencedCode', 'CodeBlock', 'FrontMatter'])

/**
 * 閉じのフェンスがあるか(インデントのコードブロックは false)。入力中や、リスト項目・引用が先に終わった
 * フェンスは閉じないまま終わり、最後の行も中身になる
 */
function hasClosingFence(node: SyntaxNode): boolean {
  const last = node.lastChild
  return (
    node.name !== 'CodeBlock' &&
    last !== null &&
    (last.name === 'CodeMark' || last.name === 'FrontMatterMark') &&
    last.from > node.from
  )
}

/** コードブロックを行番号の範囲で列挙する。closed は閉じのフェンスがあるか */
export function forEachCodeBlock(
  tree: Tree,
  doc: Text,
  visit: (kind: CodeBlockKind, startLine: number, endLine: number, closed: boolean) => void,
): void {
  tree.iterate({
    enter(node) {
      if (!CODE_BLOCK_KINDS.has(node.name)) return
      const closed = hasClosingFence(node.node)
      visit(
        node.name as CodeBlockKind,
        doc.lineAt(node.from).number,
        doc.lineAt(node.to).number,
        closed,
      )
    },
  })
}

/**
 * コードブロックの中身の行(フェンスの行を除く)。インデントのコードブロックにはフェンスが無く、
 * 閉じていないフェンスは最後の行も中身。中身の行が無ければ null
 */
export function codeBlockContentLines(
  kind: CodeBlockKind,
  startLine: number,
  endLine: number,
  closed: boolean,
): { first: number; last: number } | null {
  const first = kind === 'CodeBlock' ? startLine : startLine + 1
  const last = closed ? endLine - 1 : endLine
  return first <= last ? { first, last } : null
}

export function collectCodeBlockLines(tree: Tree, doc: Text): Set<number> {
  const codeLines = new Set<number>()
  forEachCodeBlock(tree, doc, (_kind, startLine, endLine) => {
    for (let i = startLine; i <= endLine; i++) codeLines.add(i)
  })
  return codeLines
}

export const RAW_HTML_BLOCKS: ReadonlySet<string> = new Set([
  'HTMLBlock',
  'CommentBlock',
  'ProcessingInstructionBlock',
])

/** HTML ブロック・HTML コメント・<?…?> のブロックの行。中身は生の HTML なので、表や数式として描かない */
export function collectHtmlBlockLines(tree: Tree, doc: Text): Set<number> {
  const lines = new Set<number>()
  tree.iterate({
    enter(node) {
      if (!RAW_HTML_BLOCKS.has(node.name)) return
      const last = doc.lineAt(node.to).number
      for (let n = doc.lineAt(node.from).number; n <= last; n++) lines.add(n)
      return false
    },
  })
  return lines
}

/** pos を含む FencedCode ノードの範囲と、閉じのフェンスがあるか。無ければ null */
export function fencedCodeAt(
  tree: Tree,
  pos: number,
): { from: number; to: number; closed: boolean } | null {
  let node = tree.resolve(pos, 1)
  while (true) {
    if (node.name === 'FencedCode') {
      return { from: node.from, to: node.to, closed: hasClosingFence(node) }
    }
    if (!node.parent) return null
    node = node.parent
  }
}

/** pos を含む FencedCode / CodeBlock / FrontMatter ノードの範囲。無ければ null */
export function codeBlockAt(tree: Tree, pos: number): { from: number; to: number } | null {
  for (let node: SyntaxNode | null = tree.resolve(pos, 1); node; node = node.parent) {
    if (CODE_BLOCK_KINDS.has(node.name)) return { from: node.from, to: node.to }
  }
  return null
}
