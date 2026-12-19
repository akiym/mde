import type { Text } from '@codemirror/state'
import type { Parser, Tree } from '@lezer/common'

import { markdown } from '@codemirror/lang-markdown'
import { tags } from '@lezer/highlight'
import {
  type BlockContext,
  type InlineContext,
  type LeafBlock,
  type LeafBlockParser,
  type Line,
  type MarkdownConfig,
  type MarkdownParser,
  Strikethrough,
} from '@lezer/markdown'

import { loadLanguageDescription, resolveCodeLanguage } from './codeLanguage.ts'
import { highlightMarkTag, highlightTag } from './highlight.ts'
import { isTableRow, isTableStart } from './tableSyntax.ts'

const HighlightDelim = { resolve: 'Highlight', mark: 'HighlightMark' }

export const Highlight: MarkdownConfig = {
  defineNodes: [
    // 中の強調やコードにも付くよう子へ継承させる(Strikethrough と同じ)。継承しないと背景がそこだけ途切れる
    { name: 'Highlight', style: { 'Highlight/...': highlightTag } },
    { name: 'HighlightMark', style: highlightMarkTag },
  ],
  parseInline: [
    {
      name: 'Highlight',
      parse(cx: InlineContext, next: number, pos: number) {
        if (next !== 61 || cx.char(pos + 1) !== 61) return -1
        const before = cx.slice(pos - 1, pos)
        const after = cx.slice(pos + 2, pos + 3)
        const sBefore = /\s|^$/.test(before)
        const sAfter = /\s|^$/.test(after)
        const pBefore = /[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/.test(before)
        const pAfter = /[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]/.test(after)
        const canOpen = !sAfter && (!pAfter || sBefore || pBefore)
        const canClose = !sBefore && (!pBefore || sAfter || pAfter)
        return cx.addDelimiter(HighlightDelim, pos, pos + 2, canOpen, canClose)
      },
      before: 'Emphasis',
    },
  ],
}

/**
 * 段落の中に表(| で始まる行の連なりで、2 行目が列数の同じ区切り行)があるか。形は tableSource と同じだが、
 * こちらは容器の記号を除いた段落の中身を見るので、tableSource が描かない引用の中の表でも true になる
 * (GFM ではそれも表なので、見出しにしないのは食い違わない)。引用の中の行は scrub で行頭が空白に
 * なっているので、行頭の空白を飛ばして見る
 */
function containsTable(content: string): boolean {
  const lines = content.split('\n')
  for (let i = 0; i + 1 < lines.length; i++) {
    const startsRun = isTableRow(lines[i]!) && (i === 0 || !isTableRow(lines[i - 1]!))
    if (startsRun && isTableStart(lines[i]!, lines[i + 1]!)) return true
  }
  return false
}

/**
 * 表を含む段落の ---・--・=== を setext 見出しの下線にしない。CommonMark では段落ごと見出しになり、
 * 表の行まで見出しの文字サイズと罫線になる(GFM ではこれらの行は表の行か水平線で、見出しにはならない)。
 * 下線の行で段落を閉じると、--- は HorizontalRule に、=== や -- は新しい段落になる。
 * endLeaf は leaf parser(SetextHeading)より先に呼ばれる
 */
const TableBreak: MarkdownConfig = {
  parseBlock: [
    {
      name: 'TableBreak',
      endLeaf(_cx, line: Line, leaf: LeafBlock) {
        return setextUnderlineEnd(line) >= 0 && containsTable(leaf.content)
      },
    },
  ],
}

/** setext の下線(= か - の並び)なら下線の終わりの位置、でなければ -1。@lezer/markdown の isSetextUnderline と同じ */
function setextUnderlineEnd(line: Line): number {
  if ((line.next !== 61 && line.next !== 45) || line.indent >= line.baseIndent + 4) return -1
  let pos = line.pos + 1
  while (pos < line.text.length && line.text.charCodeAt(pos) === line.next) pos++
  const end = pos
  while (pos < line.text.length && /[ \t\r\n]/.test(line.text[pos]!)) pos++
  return pos === line.text.length ? end : -1
}

/**
 * @lezer/markdown の SetextHeading は下線の行の引用記号(line.markers)を木に入れないので、
 * 引用の中の setext 見出しでは下線の行の > が QuoteMark にならず、罫線に置き換わらずに残る。
 * 引用記号のある下線の行だけ、組み込みより先に同じ規則で見出しにして markers を子に含める
 */
class QuotedSetextHeadingParser implements LeafBlockParser {
  nextLine(cx: BlockContext, line: Line, leaf: LeafBlock): boolean {
    if (line.markers.length === 0) return false
    // 遅延継続行(すべての引用・リスト項目の続きになっていない行)は下線にならない。
    // 組み込みと同じ判定に要る line.depth は型定義に無いので、無ければ組み込みに任せる
    const depth = (line as unknown as { depth?: unknown }).depth
    if (typeof depth !== 'number' || depth < cx.depth) return false
    const underline = setextUnderlineEnd(line)
    if (underline < 0) return false
    const type = line.next === 61 ? 'SetextHeading1' : 'SetextHeading2'
    // nextLine で line が次の行に変わるので先に取っておく
    const markers = line.markers.slice()
    const mark = cx.elt('HeaderMark', cx.lineStart + line.pos, cx.lineStart + underline)
    cx.nextLine()
    cx.addLeafElement(
      leaf,
      cx.elt(type, leaf.start, cx.prevLineEnd(), [
        ...cx.parser.parseInline(leaf.content, leaf.start),
        ...markers,
        mark,
      ]),
    )
    return true
  }

  finish(): boolean {
    return false
  }
}

// 組み込みの SetextHeading は残す(外すと --- が setext より水平線として優先される)
const QuotedSetextHeading: MarkdownConfig = {
  parseBlock: [
    {
      name: 'QuotedSetextHeading',
      leaf: () => new QuotedSetextHeadingParser(),
      before: 'SetextHeading',
    },
  ],
}

const FRONT_MATTER_OPEN = /^---[ \t]*$/
const FRONT_MATTER_CLOSE = /^(?:---|\.\.\.)[ \t]*$/
const YAML_KEY = /^[^\s#:]+:(?:[ \t]|$)/

/**
 * 文書の先頭の --- で囲んだ YAML(フロントマター)。CommonMark のままだと水平線と setext 見出しになる。
 * ブロックの parser は次の 1 行しか先読みできず閉じの有無を確かめられないので、2 行目が YAML のキー
 * のときだけフロントマターとみなす(先頭の水平線や「---」「# 見出し」のスライドと取り違えない)。
 * 閉じが無ければ、閉じていないコードフェンスと同じく文末まで
 */
const FrontMatter: MarkdownConfig = {
  defineNodes: [
    { name: 'FrontMatter', block: true },
    { name: 'FrontMatterMark', style: tags.processingInstruction },
    { name: 'FrontMatterContent', style: tags.monospace },
  ],
  parseBlock: [
    {
      name: 'FrontMatter',
      before: 'HorizontalRule',
      parse(cx, line) {
        if (cx.lineStart !== 0 || cx.depth !== 1) return false
        if (!FRONT_MATTER_OPEN.test(line.text) || !YAML_KEY.test(cx.peekLine())) return false
        const children = [cx.elt('FrontMatterMark', 0, 3)]
        let contentFrom = -1
        let contentTo = -1
        let close = null
        while (cx.nextLine()) {
          if (FRONT_MATTER_CLOSE.test(line.text)) {
            close = cx.elt('FrontMatterMark', cx.lineStart, cx.lineStart + 3)
            cx.nextLine()
            break
          }
          if (contentFrom < 0) contentFrom = cx.lineStart
          contentTo = cx.lineStart + line.text.length
        }
        if (contentFrom >= 0) children.push(cx.elt('FrontMatterContent', contentFrom, contentTo))
        if (close) children.push(close)
        cx.addElement(cx.elt('FrontMatter', 0, cx.prevLineEnd(), children))
        return true
      },
    },
  ],
}

export const markdownLanguage = () =>
  markdown({
    extensions: [Strikethrough, Highlight, TableBreak, QuotedSetextHeading, FrontMatter],
    codeLanguages: (info) => resolveCodeLanguage(info),
  })

// editor と同じ設定の parser を 1 つだけ持つ。lang-markdown はロード済みの言語を
// LanguageDescription.support から見つけるので、preloadCodeLanguages の後は同じ parser で入れ子の木が出る。
// Language.parser の型は Parser だが、実体は configure できる MarkdownParser
const configuredParser = markdownLanguage().language.parser as MarkdownParser
export const markdownParser: Parser = configuredParser

export function parseMarkdown(doc: Text | string): Tree {
  return markdownParser.parse(typeof doc === 'string' ? doc : doc.toString())
}

// 表のセルは GFM と同じくインラインだけで読む。ブロックの記法を外すと、どんな文字列も 1 つの段落になる
const inlineOnlyParser = configuredParser.configure({
  remove: [
    'LinkReference',
    'IndentedCode',
    'FencedCode',
    'Blockquote',
    'HorizontalRule',
    'BulletList',
    'OrderedList',
    'ATXHeading',
    'HTMLBlock',
    'SetextHeading',
  ],
})

/** 1 行の文字列をインラインの Markdown として解析する(行頭の # や - を見出しやリストにしない) */
export function parseInlineMarkdown(text: string): Tree {
  return inlineOnlyParser.parse(text)
}

/** コードフェンスの言語名(CodeInfo の最初の語) */
function codeFenceLanguages(doc: string): string[] {
  const tree = markdownParser.parse(doc)
  const names = new Set<string>()
  tree.iterate({
    enter(node) {
      if (node.name !== 'CodeInfo') return
      const info = /\S*/.exec(doc.slice(node.from, node.to))?.[0] ?? ''
      if (info) names.add(info)
    },
  })
  return [...names]
}

/**
 * コードフェンスで使われている言語を先に読み込む。無い言語や失敗は無視する。
 * この呼び出しで 1 つでも新たに読み込めたら true (呼び出し側は再描画の要否に使う)
 */
export async function preloadCodeLanguages(doc: string): Promise<boolean> {
  const loaded = await Promise.all(
    codeFenceLanguages(doc).map((name) => loadLanguageDescription(resolveCodeLanguage(name))),
  )
  return loaded.some(Boolean)
}
