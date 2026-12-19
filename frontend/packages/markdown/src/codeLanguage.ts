import { LanguageDescription } from '@codemirror/language'
import { languages } from '@codemirror/language-data'

// language-data は LaTeX の拡張子に "text" を含むので、拡張子として引く前に平文の名前を除く
const PLAIN_TEXT = new Set(['text', 'plaintext', 'txt'])

/**
 * フェンスの言語名を解決する。fuzzy 一致は "text" を LaTeX ("tex") に当ててしまうので使わず、
 * alias の完全一致 → 無ければ拡張子として扱う (py / rs / kt など、ホストが拡張子を渡す場合)
 */
export function resolveCodeLanguage(name: string): LanguageDescription | null {
  const trimmed = name.trim()
  if (!trimmed || PLAIN_TEXT.has(trimmed.toLowerCase())) return null
  return (
    LanguageDescription.matchLanguageName(languages, trimmed, false) ??
    LanguageDescription.matchFilename(languages, `file.${trimmed}`)
  )
}

/** 言語を読み込む。この呼び出しで新たに読み込めたときだけ true (無い言語・ロード済み・失敗は false) */
export async function loadLanguageDescription(desc: LanguageDescription | null): Promise<boolean> {
  if (!desc || desc.support) return false
  try {
    await desc.load()
    return true
  } catch {
    // 色無しで出す
    return false
  }
}
