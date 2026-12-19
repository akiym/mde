import type { SyntaxNode, Tree } from '@lezer/common'

import type { DecorationSource, RenderContext } from './model.ts'

import { collectCodeBlockLines } from './codeFence.ts'

export interface UrlRange {
  from: number
  to: number
  url: string
}

// Based on linkify-it's src_domain / src_host pattern:
// Domain label: starts and ends with alphanumeric, may contain hyphens
// Host: one or more labels separated by dots
// Port: optional :1-65535
// Path: starts with /?#, excludes whitespace and backtick (to respect inline code boundaries)
const LABEL = '[a-zA-Z0-9](?:[a-zA-Z0-9-]*[a-zA-Z0-9])?'
const HOST = `(?:${LABEL}(?:\\.${LABEL})*)`
const PORT = '(?::\\d{1,5})?'
const PATH = '(?:[/?#][^\\s`]*)?'
const URL_RE = new RegExp(`https?://${HOST}${PORT}${PATH}`, 'g')

// Based on linkify-it's src_path balanced bracket handling:
// Trim trailing punctuation while respecting balanced parentheses.
// Like GFM's extended autolinks, trailing * _ ~ are left out so that **url** or ~~url~~
// does not carry the emphasis marks into the href.
export function trimUrlTail(url: string): string {
  let result = url
  while (result.length > 0) {
    const last = result[result.length - 1]!
    if (last === ')') {
      const open = (result.match(/\(/g) || []).length
      const close = (result.match(/\)/g) || []).length
      if (close > open) {
        result = result.slice(0, -1)
        continue
      }
      break
    }
    if (/[.,;:!?>}\]"'*_~]/.test(last)) {
      result = result.slice(0, -1)
      continue
    }
    break
  }
  return result
}

const insideInlineCode = (tree: Tree, pos: number): boolean => {
  for (let node: SyntaxNode | null = tree.resolveInner(pos, 1); node; node = node.parent) {
    if (node.name === 'InlineCode') return true
  }
  return false
}

export function findUrls(ctx: RenderContext): UrlRange[] {
  const { doc, tree } = ctx
  const ranges: UrlRange[] = []
  const codeFenceLines = collectCodeBlockLines(tree, doc)

  for (let n = 1; n <= doc.lines; n++) {
    if (codeFenceLines.has(n)) continue
    const line = doc.line(n)
    const lineText = line.text

    URL_RE.lastIndex = 0
    let match
    while ((match = URL_RE.exec(lineText)) !== null) {
      if (lineText.substring(0, match.index).endsWith('](')) continue

      const url = trimUrlTail(match[0])
      const urlStart = match.index
      const urlEnd = urlStart + url.length

      if (insideInlineCode(tree, line.from + urlStart)) continue

      ranges.push({ from: line.from + urlStart, to: line.from + urlEnd, url })
    }
  }

  return ranges
}

export const urlSource: DecorationSource = (ctx) =>
  findUrls(ctx).map(({ from, to, url }) => ({
    kind: 'mark',
    from,
    to,
    class: 'cm-url-link',
    href: url,
  }))
