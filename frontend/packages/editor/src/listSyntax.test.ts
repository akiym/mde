import { describe, it, expect } from 'vitest'

import { adjustBlockIndent, bulletPrefixLength, getLineIndent, isBulletLine } from './listSyntax.ts'

describe('getLineIndent', () => {
  it('インデントなしの行は0を返す', () => {
    expect(getLineIndent('- item')).toBe(0)
  })

  it('2スペースインデントを返す', () => {
    expect(getLineIndent('  - item')).toBe(2)
  })

  it('4スペースインデントを返す', () => {
    expect(getLineIndent('    - item')).toBe(4)
  })

  it('空文字列は0を返す', () => {
    expect(getLineIndent('')).toBe(0)
  })
})

describe('isBulletLine', () => {
  it('ハイフンリストを検出する', () => {
    expect(isBulletLine('- item')).toBe(true)
  })

  it('アスタリスクリストを検出する', () => {
    expect(isBulletLine('* item')).toBe(true)
  })

  it('プラスリストを検出する', () => {
    expect(isBulletLine('+ item')).toBe(true)
  })

  it('インデント付きリストを検出する', () => {
    expect(isBulletLine('  - item')).toBe(true)
  })

  it('リストでない行と順序付きリストはfalseを返す', () => {
    expect(isBulletLine('normal text')).toBe(false)
    expect(isBulletLine('')).toBe(false)
    expect(isBulletLine('# heading')).toBe(false)
    expect(isBulletLine('1. item')).toBe(false)
  })

  it('マーカー後にスペースがない場合はfalseを返す', () => {
    expect(isBulletLine('-item')).toBe(false)
  })

  it('水平線はリストの行にしない', () => {
    expect(isBulletLine('- - -')).toBe(false)
    expect(isBulletLine('* * *')).toBe(false)
    expect(isBulletLine('- ---')).toBe(false)
    expect(isBulletLine('- - x')).toBe(true)
  })
})

describe('bulletPrefixLength', () => {
  it('記号と後ろの空白までの長さを返す', () => {
    expect(bulletPrefixLength('- a')).toBe(2)
    expect(bulletPrefixLength('  *   a')).toBe(6)
  })

  it('順序付きリスト・水平線・リストでない行は null', () => {
    expect(bulletPrefixLength('1. a')).toBeNull()
    expect(bulletPrefixLength('- - -')).toBeNull()
    expect(bulletPrefixLength('text')).toBeNull()
  })
})

describe('adjustBlockIndent', () => {
  it('正のデルタでインデントを増やす', () => {
    expect(adjustBlockIndent('- a\n  - b', 2)).toBe('  - a\n    - b')
  })

  it('負のデルタでインデントを減らす', () => {
    expect(adjustBlockIndent('  - a\n    - b', -2)).toBe('- a\n  - b')
  })

  it('デルタ0で変更なし', () => {
    expect(adjustBlockIndent('- a', 0)).toBe('- a')
  })

  it('インデント以上に減らそうとしても安全', () => {
    expect(adjustBlockIndent('- a', -4)).toBe('- a')
  })
})
