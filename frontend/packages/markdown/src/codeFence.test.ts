import { describe, expect, it } from 'vitest'

import {
  codeBlockAt,
  codeBlockContentLines,
  collectCodeBlockLines,
  fencedCodeAt,
  forEachCodeBlock,
} from './codeFence.ts'
import { makeContext } from './test/context.ts'

function linesFor(source: string): number[] {
  const ctx = makeContext(source)
  return [...collectCodeBlockLines(ctx.tree, ctx.doc)].sort((a, b) => a - b)
}

describe('collectCodeBlockLines', () => {
  it('コードブロックがない場合は空を返す', () => {
    expect(linesFor('# heading\n\ntext')).toEqual([])
  })

  it('フェンスの開始行と終了行を含めて収集する', () => {
    expect(linesFor('text\n```js\nconst a = 1\n```\ntext')).toEqual([2, 3, 4])
  })

  it('複数のコードブロックをすべて収集する', () => {
    expect(linesFor('```\na\n```\ntext\n```\nb\n```')).toEqual([1, 2, 3, 5, 6, 7])
  })

  it('フェンスの行とインデントのコードブロックの行を集める', () => {
    expect(linesFor('a\n```\nb\n```\nc\n\n    d')).toEqual([2, 3, 4, 7])
  })

  it('インデントされたコードブロックを収集する', () => {
    expect(linesFor('text\n\n    indented code\n\ntext')).toEqual([3])
  })

  it('閉じられていないフェンスは文末まで収集する', () => {
    expect(linesFor('text\n```\nunclosed\nstill code')).toEqual([2, 3, 4])
  })

  it('~~~のフェンスも収集する', () => {
    expect(linesFor('text\n~~~\ncode\n~~~')).toEqual([2, 3, 4])
  })
})

describe('fencedCodeAt', () => {
  it('フェンスの中の位置からフェンスの範囲を返し、外では null', () => {
    const ctx = makeContext('a\n```\nb\n```')
    expect(fencedCodeAt(ctx.tree, 6)).toEqual({ from: 2, to: 11, closed: true })
    expect(fencedCodeAt(ctx.tree, 0)).toBeNull()
  })

  it('フェンス内の位置ならブロックの範囲を返す', () => {
    const ctx = makeContext('a\n```js\nx\n```\nb')
    expect(fencedCodeAt(ctx.tree, ctx.doc.line(3).from)).toEqual({
      from: ctx.doc.line(2).from,
      to: ctx.doc.line(4).to,
      closed: true,
    })
  })

  it('閉じていないフェンスは closed を false にする', () => {
    const ctx = makeContext('```\nx\ny')
    expect(fencedCodeAt(ctx.tree, 4)).toEqual({ from: 0, to: 7, closed: false })
  })
})

describe('forEachCodeBlock', () => {
  it('フェンスとインデントコードブロックを種類付きで列挙する', () => {
    const ctx = makeContext('```\nx\n```\n\n    indented\n')
    const seen: [string, number, number][] = []
    forEachCodeBlock(ctx.tree, ctx.doc, (kind, a, b) => seen.push([kind, a, b]))
    expect(seen).toEqual([
      ['FencedCode', 1, 3],
      ['CodeBlock', 5, 5],
    ])
  })

  it('閉じのフェンスがあるときだけ closed を true にする', () => {
    const closed = (source: string) => {
      const ctx = makeContext(source)
      const seen: boolean[] = []
      forEachCodeBlock(ctx.tree, ctx.doc, (_kind, _a, _b, c) => seen.push(c))
      return seen
    }
    expect(closed('```\nx\n```')).toEqual([true])
    expect(closed('```\n```')).toEqual([true])
    expect(closed('```js\nx')).toEqual([false])
    expect(closed('```js')).toEqual([false])
    expect(closed('- ```\n  x\ny')).toEqual([false])
    expect(closed('    indented')).toEqual([false])
  })
})

describe('codeBlockContentLines', () => {
  it('フェンスの行を除いた中身の行を返す', () => {
    expect(codeBlockContentLines('FencedCode', 2, 4, true)).toEqual({ first: 3, last: 3 })
    expect(codeBlockContentLines('FrontMatter', 1, 3, true)).toEqual({ first: 2, last: 2 })
  })

  it('閉じていないフェンスは最後の行も中身', () => {
    expect(codeBlockContentLines('FencedCode', 2, 4, false)).toEqual({ first: 3, last: 4 })
  })

  it('インデントのコードブロックはフェンスが無いので全部の行が中身', () => {
    expect(codeBlockContentLines('CodeBlock', 5, 6, false)).toEqual({ first: 5, last: 6 })
  })

  it('中身の行が無ければ null', () => {
    expect(codeBlockContentLines('FencedCode', 1, 2, true)).toBeNull()
    expect(codeBlockContentLines('FencedCode', 1, 1, false)).toBeNull()
  })
})

describe('フロントマターをコードブロックとして扱う', () => {
  it('forEachCodeBlock はフロントマターを FrontMatter として列挙し、閉じの有無を渡す', () => {
    const seen = (source: string) => {
      const ctx = makeContext(source)
      const found: [string, number, number, boolean][] = []
      forEachCodeBlock(ctx.tree, ctx.doc, (kind, a, b, closed) => found.push([kind, a, b, closed]))
      return found
    }
    expect(seen('---\ntitle: x\n---\nbody')).toEqual([['FrontMatter', 1, 3, true]])
    expect(seen('---\ntitle: x\nbody')).toEqual([['FrontMatter', 1, 3, false]])
  })

  it('フロントマターの行はコードブロックの行に含め、中の位置は codeBlockAt で引ける', () => {
    expect(linesFor('---\ntitle: x\n---\nbody')).toEqual([1, 2, 3])
    const ctx = makeContext('---\ntitle: x\n---\nbody')
    expect(codeBlockAt(ctx.tree, 5)).toEqual({ from: 0, to: 16 })
  })
})
