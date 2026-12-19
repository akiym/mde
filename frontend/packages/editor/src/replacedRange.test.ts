import { describe, expect, it } from 'vitest'

import { replacedRange, replacedRanges } from './replacedRange.ts'

const apply = (before: string, after: string): string => {
  const { from, to, insert } = replacedRange(before, after)
  return before.slice(0, from) + insert + before.slice(to)
}

describe('replacedRange', () => {
  it('前後の共通部分を除いた範囲だけを置き換える', () => {
    expect(replacedRange('- a\n- b\n- c', '- a\n- x\n- c')).toEqual({ from: 6, to: 7, insert: 'x' })
  })

  it('挿入だけ・削除だけも 1 つの範囲になる', () => {
    expect(replacedRange('ac', 'abc')).toEqual({ from: 1, to: 1, insert: 'b' })
    expect(replacedRange('abc', 'ac')).toEqual({ from: 1, to: 2, insert: '' })
  })

  it('繰り返しのある文字列でも、前後の共通部分が重ならない', () => {
    expect(replacedRange('aa', 'aaa')).toEqual({ from: 2, to: 2, insert: 'a' })
    expect(replacedRange('aaa', 'aa')).toEqual({ from: 2, to: 3, insert: '' })
  })

  it('同じ文字列なら何も置き換えない', () => {
    expect(replacedRange('abc', 'abc')).toEqual({ from: 3, to: 3, insert: '' })
  })

  it.each([
    ['', 'abc'],
    ['abc', ''],
    ['abc', 'xyz'],
    ['abcabc', 'abc'],
    ['# t\n- a\n  - b', '# t\n\n- a\n  - b\n'],
  ])('置き換えた結果は after になる: %j → %j', (before, after) => {
    expect(apply(before, after)).toBe(after)
  })
})

describe('replacedRanges', () => {
  const apply = (before: string, changes: { from: number; to: number; insert: string }[]) => {
    let result = before
    for (const change of changes.toReversed()) {
      result = result.slice(0, change.from) + change.insert + result.slice(change.to)
    }
    return result
  }

  it('同じ文字列なら置き換えが無い', () => {
    expect(replacedRanges('one\ntwo', 'one\ntwo')).toEqual([])
  })

  it('1 行の中の変更は 1 つの置き換えにする', () => {
    expect(replacedRanges('one\ntwo\nthree', 'one\ntwo!\nthree')).toEqual([
      { from: 7, to: 7, insert: '!' },
    ])
  })

  it('離れた 2 箇所の変更は、間の変わっていない行をまたがない', () => {
    const before = 'one\ntwo\nthree'
    const after = 'zero\none\ntwo\nthree!'
    const changes = replacedRanges(before, after)

    expect(apply(before, changes)).toBe(after)
    // 「two」の行(4〜8)に触れる置き換えが無い
    expect(changes.every((change) => change.to <= 4 || change.from >= 8)).toBe(true)
  })

  it('行の削除と追加が混ざっても after になる', () => {
    const before = 'a\nb\nc\nd\ne\nf\n'
    const after = 'a\nc\nX\nd\nf\nY\nZ'
    const changes = replacedRanges(before, after)

    expect(apply(before, changes)).toBe(after)
    expect(changes.length).toBeGreaterThan(1)
  })

  it('位置は昇順で重ならない', () => {
    const changes = replacedRanges('a\nb\nc\nd\ne\n', 'A\nb\nC\nd\nE\n')

    for (let k = 1; k < changes.length; k++) {
      expect(changes[k].from).toBeGreaterThan(changes[k - 1].to)
    }
    expect(changes).toHaveLength(3)
  })

  it('ランダムな行の編集でも after になる', () => {
    let seed = 1
    const random = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648
      return seed % n
    }
    const lines = () => Array.from({ length: random(12) }, () => 'abc'[random(3)]).join('\n')
    for (let k = 0; k < 300; k++) {
      const before = lines()
      const after = lines()
      expect(apply(before, replacedRanges(before, after))).toBe(after)
    }
  })
})
