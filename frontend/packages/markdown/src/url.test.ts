import { describe, expect, it } from 'vitest'

import { makeContext } from './test/context.ts'
import { findUrls, urlSource } from './url.ts'

describe('urlSource', () => {
  it('裸の URL を href 付きの mark にする', () => {
    expect(urlSource(makeContext('see https://example.com/a).'))).toEqual([
      { kind: 'mark', from: 4, to: 25, class: 'cm-url-link', href: 'https://example.com/a' },
    ])
  })
})

describe('findUrls と強調', () => {
  it('強調や取り消し線で囲んだ URL の末尾の * _ ~ を URL に含めない（GFM の autolink と同じ）', () => {
    const doc = '**https://example.com/a** _https://example.com/b_ ~~https://example.com/c~~'
    expect(findUrls(makeContext(doc)).map((r) => r.url)).toEqual([
      'https://example.com/a',
      'https://example.com/b',
      'https://example.com/c',
    ])
  })

  it('URL の途中の * _ ~ は残す', () => {
    expect(findUrls(makeContext('https://example.com/~a/b_c*d')).map((r) => r.url)).toEqual([
      'https://example.com/~a/b_c*d',
    ])
  })
})

describe('findUrls とインラインコード', () => {
  it('エスケープしたバッククォートはインラインコードを作らない', () => {
    expect(findUrls(makeContext('\\` https://x.test/ \\`')).map((r) => r.url)).toEqual([
      'https://x.test/',
    ])
  })
})
