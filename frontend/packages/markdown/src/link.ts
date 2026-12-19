import type { Text } from '@codemirror/state'
import type { SyntaxNode, Tree } from '@lezer/common'

import type { Deco, DecorationSource, Widget } from './model.ts'

import { h } from './h.ts'
import { highlightSource } from './highlight.ts'
import { renderInline } from './inline.ts'
import { inlineMarkSource } from './inlineMark.ts'
import { mathInlineSource } from './math.ts'
import { cursorOnLine } from './model.ts'

export interface InlineLink {
  from: number
  to: number
  /** `[]` の中の生の文字列 */
  text: string
  url: string
  node: SyntaxNode
}

/**
 * 本文に書かれたリンク先から、CommonMark で URL の一部にならない書き方(空白を含めるための <…> と、
 * バックスラッシュのエスケープ)を外す
 */
function linkDestination(raw: string): string {
  const inner = raw.startsWith('<') && raw.endsWith('>') ? raw.slice(1, -1) : raw
  return inner.replace(/\\([!-/:-@[-`{-~])/g, '$1')
}

/**
 * パーサが `[text](url)` / `![alt](url)` と認めたもの。参照形式と行をまたぐものは除く
 * (行をまたぐ replace は ViewPlugin の装飾にできない)
 */
export function findInlineLinks(tree: Tree, doc: Text, name: 'Link' | 'Image'): InlineLink[] {
  const found: InlineLink[] = []
  tree.iterate({
    enter(ref) {
      if (ref.name !== name) return
      const node = ref.node
      const marks = node.getChildren('LinkMark')
      const url = node.getChild('URL')
      if (url && marks.length >= 2 && doc.lineAt(node.from).number === doc.lineAt(node.to).number) {
        found.push({
          from: node.from,
          to: node.to,
          text: doc.sliceString(marks[0]!.to, marks[1]!.from),
          url: linkDestination(doc.sliceString(url.from, url.to)),
          node,
        })
      }
      return false
    },
  })
  return found
}

const isHttpUrl = (url: string): boolean => {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

export interface LinkOptions {
  target?: '_blank'
}

// リンクのテキストの中の強調・コード・数式。<a> の中に <a> を作らないよう URL・リンク・画像は描かない
const linkTextSources: readonly DecorationSource[] = [
  highlightSource,
  inlineMarkSource,
  mathInlineSource,
]
const NO_ASSETS = { dark: false, basePath: null, imageUrl: (path: string) => path }

export class LinkWidget implements Widget {
  readonly key: string
  constructor(
    readonly text: string,
    readonly url: string,
    readonly target?: '_blank',
  ) {
    this.key = `link:${target ?? ''}:${url}:${text}`
  }
  render() {
    return h(
      'a',
      {
        class: 'cm-markdown-link',
        href: this.url,
        title: this.url,
        target: this.target,
        rel: this.target ? 'noreferrer' : undefined,
      },
      ...renderInline(this.text, linkTextSources, NO_ASSETS),
    )
  }
  ignoreEvent(e: Event) {
    return e instanceof MouseEvent && e.metaKey
  }
}

export function linkSource(options: LinkOptions = {}): DecorationSource {
  return ({ doc, tree, cursor }) => {
    const decos: Deco[] = []
    for (const link of findInlineLinks(tree, doc, 'Link')) {
      if (cursorOnLine(cursor, doc.lineAt(link.from).number)) continue
      if (!isHttpUrl(link.url) || link.node.getChild('Image')) continue
      decos.push({
        kind: 'replace',
        from: link.from,
        to: link.to,
        widget: new LinkWidget(link.text, link.url, options.target),
      })
    }

    return decos
  }
}
