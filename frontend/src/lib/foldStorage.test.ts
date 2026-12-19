import type { FoldState } from '@akiym/mde-editor'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { FOLD_STATE_KEY, FOLD_STATE_MAX_FILES, loadFolds, saveFolds } from './foldStorage'

const F: FoldState = [
  { line: 2, text: '- a' },
  { line: 5, text: '# h' },
]
const G: FoldState = [{ line: 1, text: '## g' }]

function readRaw(): Record<string, unknown> {
  return JSON.parse(localStorage.getItem(FOLD_STATE_KEY)!)
}

function fill(count: number) {
  for (let i = 1; i <= count; i++) saveFolds(`/f${i}.md`, F, i)
}

describe('foldStorage', () => {
  beforeEach(() => localStorage.clear())
  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('保存した値を読める', () => {
    saveFolds('/a.md', F)
    expect(loadFolds('/a.md')).toEqual(F)
    expect(loadFolds('/b.md')).toEqual([])
  })

  it('ファイルごとに分かれる', () => {
    saveFolds('/a.md', F)
    saveFolds('/b.md', G)
    expect(loadFolds('/a.md')).toEqual(F)
    expect(loadFolds('/b.md')).toEqual(G)
  })

  it('空を保存すると項目が消える', () => {
    saveFolds('/a.md', F)
    saveFolds('/a.md', [])
    expect(readRaw()).not.toHaveProperty('/a.md')
  })

  it('200 件を超えたら古いものから捨てる', () => {
    fill(FOLD_STATE_MAX_FILES + 1)
    expect(loadFolds('/f1.md')).toEqual([])
    for (let i = 2; i <= FOLD_STATE_MAX_FILES + 1; i++) {
      expect(loadFolds(`/f${i}.md`)).toEqual(F)
    }
  })

  it('書き直すと新しい扱いになる', () => {
    fill(FOLD_STATE_MAX_FILES)
    saveFolds('/f1.md', G, 1000)
    saveFolds('/extra.md', F, 1001)
    expect(loadFolds('/f1.md')).toEqual(G)
    expect(loadFolds('/f2.md')).toEqual([])
  })

  it('読んだだけでは新しい扱いにならない', () => {
    fill(FOLD_STATE_MAX_FILES)
    loadFolds('/f1.md')
    saveFolds('/extra.md', F, 1001)
    expect(loadFolds('/f1.md')).toEqual([])
  })

  it('他の書き込みを消さない', () => {
    saveFolds('/a.md', F)
    const raw = readRaw()
    raw['/b.md'] = { folds: G, at: 1 }
    localStorage.setItem(FOLD_STATE_KEY, JSON.stringify(raw))
    saveFolds('/c.md', F)
    expect(loadFolds('/b.md')).toEqual(G)
  })

  it('JSON でない値は空として扱う', () => {
    localStorage.setItem(FOLD_STATE_KEY, '{')
    expect(loadFolds('/a.md')).toEqual([])
    expect(() => saveFolds('/a.md', F)).not.toThrow()
    expect(loadFolds('/a.md')).toEqual(F)
  })

  it('形が違う値は空として扱う', () => {
    for (const v of ['[]', '"x"', 'null']) {
      localStorage.setItem(FOLD_STATE_KEY, v)
      expect(loadFolds('/a.md')).toEqual([])
    }
    localStorage.setItem(FOLD_STATE_KEY, JSON.stringify({ '/a.md': { folds: 'x' } }))
    expect(loadFolds('/a.md')).toEqual([])
  })

  it('形が違う行だけ捨てる', () => {
    localStorage.setItem(
      FOLD_STATE_KEY,
      JSON.stringify({
        '/a.md': {
          folds: [{ line: 2, text: '- a' }, { line: '3', text: 'x' }, { line: 4 }, null],
          at: 1,
        },
      }),
    )
    expect(loadFolds('/a.md')).toEqual([{ line: 2, text: '- a' }])
  })

  it('setItem が投げても例外を外へ出さない', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('QuotaExceededError')
    })
    expect(() => saveFolds('/a.md', F)).not.toThrow()
  })
})
