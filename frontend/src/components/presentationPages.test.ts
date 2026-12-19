import { describe, it, expect } from 'vitest'

import { joinPages, splitPages } from './presentationPages'

describe('splitPages', () => {
  it('水平線でページを分割する', () => {
    const result = splitPages('# A\n\n---\n\n# B')

    expect(result.pages).toEqual(['# A\n', '# B'])
    expect(result.separators).toEqual(['---'])
  })

  it('***と___と- - -も水平線として扱う', () => {
    expect(splitPages('a\n***\nb').pages).toHaveLength(2)
    expect(splitPages('a\n___\nb').pages).toHaveLength(2)
    expect(splitPages('a\n- - -\nb').pages).toHaveLength(2)
  })

  it('記号が2個だけの行は水平線として扱わない', () => {
    expect(splitPages('a\n--\nb').pages).toEqual(['a\n--\nb'])
  })

  it('インデントのコードブロック内の水平線では分割しない', () => {
    expect(splitPages('a\n\n    ---\n\nb').pages).toHaveLength(1)
  })

  it('リスト項目の中のコードフェンス内の水平線では分割しない', () => {
    expect(splitPages('- a\n\n  ```\n  ---\n  ```\n\nb').pages).toHaveLength(1)
  })

  it('コードフェンス内の水平線では分割しない', () => {
    const result = splitPages('```\n---\n```\n---\n# B')

    expect(result.pages).toEqual(['```\n---\n```', '# B'])
    expect(result.separators).toEqual(['---'])
  })

  it('~~~のコードフェンスも認識する', () => {
    const result = splitPages('~~~\n---\n~~~\n---\n# B')

    expect(result.pages).toEqual(['~~~\n---\n~~~', '# B'])
  })

  it('開きフェンスと異なる文字では閉じない', () => {
    const result = splitPages('~~~\n---\n```\n---\n# B')

    expect(result.pages).toHaveLength(1)
  })

  it('開きフェンスより短い閉じフェンスでは閉じない', () => {
    const result = splitPages('````\n---\n```\n---\n# B')

    expect(result.pages).toHaveLength(1)
  })

  it('ページ先頭の連続改行をprefixesに退避する', () => {
    const result = splitPages('# A\n---\n\n\n# B')

    expect(result.pages[1]).toBe('# B')
    expect(result.prefixes[1]).toBe('\n\n')
  })

  it('空の文書は単一の空ページを返す', () => {
    expect(splitPages('')).toEqual({ pages: [''], prefixes: [''], separators: [] })
  })

  it('全ページが空白のみなら単一の空ページを返す', () => {
    expect(splitPages('---')).toEqual({ pages: [''], prefixes: [''], separators: [] })
  })

  it('先頭のフロントマターはスライドに出さず、1 ページ目の prefix に退避する', () => {
    const content = '---\ntitle: x\n---\n\n# A\n---\n# B'
    const result = splitPages(content)

    expect(result.pages).toEqual(['# A', '# B'])
    expect(result.prefixes[0]).toBe('---\ntitle: x\n---\n\n')
    expect(joinPages(result)).toBe(content)
  })

  it('pages・prefixes・separatorsから元の文書を復元できる', () => {
    const content = '# A\n\ntext\n\n---\n\n# B\n\n```\n---\n```\n\n***\n\n# C'

    expect(joinPages(splitPages(content))).toBe(content)
  })
})

describe('joinPages', () => {
  it('編集したページを、区切りの行とページ先頭の改行を保って組み直す', () => {
    const result = splitPages('# A\n---\n\n\n# B')

    expect(joinPages({ ...result, pages: ['# A!', '# B!'] })).toBe('# A!\n---\n\n\n# B!')
  })
})
