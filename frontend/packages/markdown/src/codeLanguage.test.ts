import { describe, expect, it } from 'vitest'

import { resolveCodeLanguage } from './codeLanguage.ts'

describe('resolveCodeLanguage', () => {
  it('平文の名前は言語にしない (fuzzy 一致や LaTeX の拡張子 "text" に当てない)', () => {
    expect(resolveCodeLanguage('text')).toBeNull()
    expect(resolveCodeLanguage('plaintext')).toBeNull()
    expect(resolveCodeLanguage('txt')).toBeNull()
    expect(resolveCodeLanguage('')).toBeNull()
  })

  it('alias の完全一致で引く', () => {
    expect(resolveCodeLanguage('ts')?.name).toBe('TypeScript')
    expect(resolveCodeLanguage('javascript')?.name).toBe('JavaScript')
  })

  it('alias に無ければ拡張子として引く', () => {
    expect(resolveCodeLanguage('py')?.name).toBe('Python')
    expect(resolveCodeLanguage('rs')?.name).toBe('Rust')
    expect(resolveCodeLanguage('md')?.name).toBe('Markdown')
  })
})
