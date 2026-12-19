import { describe, expect, it } from 'vitest'

import { loadCodeLanguage, tokenizeCode } from './codeTokens.ts'

describe('tokenizeCode', () => {
  it('未知の言語は class 無しのトークンを行ごとに返す', () => {
    expect(tokenizeCode('a\nb', 'no-such-language')).toEqual([[{ text: 'a' }], [{ text: 'b' }]])
  })

  it('空文字列は空の 1 行、末尾改行は空行として数える', () => {
    expect(tokenizeCode('', 'no-such-language')).toEqual([[]])
    expect(tokenizeCode('a\n', 'no-such-language')).toEqual([[{ text: 'a' }], []])
  })

  it('ロード後は markdownHighlighter のクラスが付く', async () => {
    await loadCodeLanguage('javascript')
    const lines = tokenizeCode('const x = 1', 'javascript')
    expect(lines).toHaveLength(1)
    expect(lines[0]!.find((t) => t.text === 'const')?.class).toBe('mde-tok-keyword')
    expect(lines[0]!.map((t) => t.text).join('')).toBe('const x = 1')
  })

  it('改行をまたぐトークンは行で分け、行数を code.split("\\n") に揃える', async () => {
    await loadCodeLanguage('javascript')
    const code = '/* a\nb */\nlet y\n'
    const lines = tokenizeCode(code, 'javascript')
    expect(lines).toHaveLength(code.split('\n').length)
    expect(lines[1]![0]).toEqual({ text: 'b */', class: 'mde-tok-comment' })
    expect(lines[3]).toEqual([])
  })

  it('無い言語の load は何もせず false を返す', async () => {
    await expect(loadCodeLanguage('no-such-language')).resolves.toBe(false)
  })

  it('ロード済みの言語の load は false を返す', async () => {
    await loadCodeLanguage('javascript')
    await expect(loadCodeLanguage('javascript')).resolves.toBe(false)
  })
})
