import { describe, expect, it } from 'vitest'

import { isMarkdownFileName } from './fileFilters'

describe('isMarkdownFileName', () => {
  it('.md と .markdown を、拡張子の大文字小文字を問わず Markdown にする', () => {
    expect(isMarkdownFileName('a.md')).toBe(true)
    expect(isMarkdownFileName('a.MD')).toBe(true)
    expect(isMarkdownFileName('a.Markdown')).toBe(true)
  })

  it('ほかの拡張子と、拡張子の無いファイルは Markdown にしない', () => {
    expect(isMarkdownFileName('a.txt')).toBe(false)
    expect(isMarkdownFileName('a.md.txt')).toBe(false)
    expect(isMarkdownFileName('md')).toBe(false)
  })
})
