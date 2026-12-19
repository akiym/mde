import { type Highlighter, highlightTree, Tag, tagHighlighter, tags } from '@lezer/highlight'

import type { DecorationSource } from './model.ts'

export const highlightTag = Tag.define()
export const highlightMarkTag = Tag.define()

// クラス名を固定にして、editor(syntaxHighlighting)と描画器(highlightTree)が同じ CSS を使えるようにする
export const markdownHighlighter: Highlighter = tagHighlighter([
  { tag: tags.heading1, class: 'mde-tok-heading1' },
  { tag: tags.heading2, class: 'mde-tok-heading2' },
  { tag: tags.heading3, class: 'mde-tok-heading3' },
  { tag: tags.heading4, class: 'mde-tok-heading4' },
  { tag: tags.heading5, class: 'mde-tok-heading5' },
  { tag: tags.heading6, class: 'mde-tok-heading6' },
  { tag: tags.strong, class: 'mde-tok-strong' },
  { tag: tags.emphasis, class: 'mde-tok-emphasis' },
  { tag: tags.strikethrough, class: 'mde-tok-strikethrough' },
  { tag: tags.link, class: 'mde-tok-link' },
  { tag: tags.url, class: 'mde-tok-url' },
  { tag: tags.monospace, class: 'mde-tok-monospace' },
  { tag: tags.quote, class: 'mde-tok-quote' },
  { tag: tags.processingInstruction, class: 'mde-tok-meta' },
  { tag: tags.contentSeparator, class: 'mde-tok-separator' },
  { tag: highlightTag, class: 'mde-tok-highlight' },
  { tag: highlightMarkTag, class: 'mde-tok-highlight-mark' },
  // コードフェンスの中(GitHub 風)
  {
    tag: [tags.keyword, tags.definitionKeyword, tags.moduleKeyword, tags.operator],
    class: 'mde-tok-keyword',
  },
  { tag: [tags.className, tags.definition(tags.typeName), tags.typeName], class: 'mde-tok-type' },
  {
    tag: [tags.function(tags.variableName), tags.function(tags.propertyName)],
    class: 'mde-tok-function',
  },
  { tag: tags.variableName, class: 'mde-tok-variable' },
  { tag: tags.propertyName, class: 'mde-tok-property' },
  { tag: [tags.string, tags.special(tags.string)], class: 'mde-tok-string' },
  { tag: [tags.number, tags.bool, tags.atom, tags.null], class: 'mde-tok-number' },
  { tag: tags.comment, class: 'mde-tok-comment' },
  { tag: [tags.punctuation, tags.bracket], class: 'mde-tok-punctuation' },
  { tag: tags.tagName, class: 'mde-tok-tag' },
  { tag: tags.attributeName, class: 'mde-tok-attribute' },
  { tag: tags.attributeValue, class: 'mde-tok-attribute-value' },
  { tag: tags.regexp, class: 'mde-tok-regexp' },
])

/** editor の syntaxHighlighting と同じ範囲に同じクラスの mark を出す */
export const highlightSource: DecorationSource = (ctx) => {
  const decos: ReturnType<DecorationSource> = []
  highlightTree(ctx.tree, markdownHighlighter, (from, to, classes) => {
    decos.push({ kind: 'mark', from, to, class: classes })
  })
  return decos
}
