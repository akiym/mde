import { collectCodeBlockLines, parseMarkdown } from '@akiym/mde-markdown'
import { Text } from '@codemirror/state'

const horizontalRulePattern = /^([-*_])(\s*\1){2,}\s*$/

export interface SplitResult {
  pages: string[]
  prefixes: string[]
  separators: string[]
}

/**
 * Split the document into presentation pages on horizontal rules, keeping the
 * separator lines and each page's leading blank lines so the original text can
 * be reassembled when a page is edited.
 */
export function splitPages(content: string): SplitResult {
  const lines = content.split('\n')
  const doc = Text.of(lines)
  const tree = parseMarkdown(doc)
  const codeBlockLines = collectCodeBlockLines(tree, doc)
  // 先頭のフロントマター(--- で囲んだ YAML)はスライドの中身ではないので、1 ページ目の prefix に退避する
  const first = tree.topNode.firstChild
  const frontMatterEnd = first?.name === 'FrontMatter' ? first.to : 0
  const rawPages: string[] = []
  const separators: string[] = []
  let currentPage: string[] = []

  lines.forEach((line, i) => {
    if (!codeBlockLines.has(i + 1) && horizontalRulePattern.test(line.trim())) {
      rawPages.push(currentPage.join('\n'))
      separators.push(line)
      currentPage = []
    } else {
      currentPage.push(line)
    }
  })

  rawPages.push(currentPage.join('\n'))

  if (rawPages.every((p) => p.trim().length === 0)) {
    return { pages: [''], prefixes: [''], separators: [] }
  }

  const prefixes: string[] = []
  const pages: string[] = []
  rawPages.forEach((raw, i) => {
    const hidden = i === 0 ? frontMatterEnd : 0
    const prefix = raw.slice(0, hidden) + (raw.slice(hidden).match(/^\n*/)?.[0] ?? '')
    prefixes.push(prefix)
    pages.push(raw.slice(prefix.length))
  })

  return { pages, prefixes, separators }
}

/** splitPages の結果から文書を組み直す。ページを編集した後の文書はこれで作る */
export function joinPages({ pages, prefixes, separators }: SplitResult): string {
  return pages
    .map((page, i) => (i === 0 ? '' : `${separators[i - 1]}\n`) + prefixes[i] + page)
    .join('\n')
}
