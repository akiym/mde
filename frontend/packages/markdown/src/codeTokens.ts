import { highlightTree } from '@lezer/highlight'

import { loadLanguageDescription, resolveCodeLanguage } from './codeLanguage.ts'
import { markdownHighlighter } from './highlight.ts'

export interface CodeToken {
  text: string
  class?: string
}

/**
 * 言語を先に読み込む。無い言語や失敗は無視して色無しで出す。
 * この呼び出しで新たに読み込めたときだけ true (ロード済み・無い言語・失敗は false)
 */
export async function loadCodeLanguage(language: string): Promise<boolean> {
  return loadLanguageDescription(resolveCodeLanguage(language))
}

/**
 * コードを行ごとのトークン列にする。言語が未ロードなら class 無しのトークンだけになる。
 * 行数は code.split('\n') と一致する (末尾改行は空行)
 */
export function tokenizeCode(code: string, language: string): CodeToken[][] {
  const lines: CodeToken[][] = [[]]
  const push = (text: string, cls?: string) => {
    const parts = text.split('\n')
    for (let i = 0; i < parts.length; i++) {
      if (i > 0) lines.push([])
      const part = parts[i]!
      if (part) lines[lines.length - 1]!.push(cls ? { text: part, class: cls } : { text: part })
    }
  }

  const parser = resolveCodeLanguage(language)?.support?.language.parser
  if (!parser) {
    push(code)
    return lines
  }
  const tree = parser.parse(code)
  let pos = 0
  highlightTree(tree, markdownHighlighter, (from, to, classes) => {
    if (from > pos) push(code.slice(pos, from))
    push(code.slice(from, to), classes)
    pos = to
  })
  if (pos < code.length) push(code.slice(pos))
  return lines
}
