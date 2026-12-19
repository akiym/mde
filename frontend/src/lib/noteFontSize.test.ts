import { describe, it, expect } from 'vitest'

import { applyNoteZoom, noteZoomFromKeyEvent, parseNoteFontSize } from './noteFontSize'

const key = (
  key: string,
  mods: Partial<Record<'ctrlKey' | 'altKey' | 'metaKey', boolean>> = {},
) => ({
  key,
  ctrlKey: false,
  altKey: false,
  metaKey: false,
  ...mods,
})

describe('applyNoteZoom', () => {
  it('1px ずつ増減する', () => {
    expect(applyNoteZoom(13, 'in')).toBe(14)
    expect(applyNoteZoom(13, 'out')).toBe(12)
  })

  it('8〜48px の範囲で止まる', () => {
    expect(applyNoteZoom(48, 'in')).toBe(48)
    expect(applyNoteZoom(8, 'out')).toBe(8)
  })

  it('リセットで 13px に戻る', () => {
    expect(applyNoteZoom(30, 'reset')).toBe(13)
  })
})

describe('parseNoteFontSize', () => {
  it('保存値を読む', () => {
    expect(parseNoteFontSize('20')).toBe(20)
  })

  it.each([null, '', 'abc', '13.5', '7', '49', '-1'])('%s は既定値にする', (stored) => {
    expect(parseNoteFontSize(stored)).toBe(13)
  })
})

describe('noteZoomFromKeyEvent', () => {
  it('mac では Cmd との組み合わせを読む', () => {
    expect(noteZoomFromKeyEvent(key('=', { metaKey: true }), true)).toBe('in')
    expect(noteZoomFromKeyEvent(key('+', { metaKey: true }), true)).toBe('in')
    expect(noteZoomFromKeyEvent(key('-', { metaKey: true }), true)).toBe('out')
    expect(noteZoomFromKeyEvent(key('_', { metaKey: true }), true)).toBe('out')
    expect(noteZoomFromKeyEvent(key('0', { metaKey: true }), true)).toBe('reset')
  })

  it('mac 以外では Ctrl との組み合わせを読む', () => {
    expect(noteZoomFromKeyEvent(key('=', { ctrlKey: true }), false)).toBe('in')
    expect(noteZoomFromKeyEvent(key('=', { metaKey: true }), false)).toBeNull()
  })

  it('修飾キーが違えば読まない', () => {
    expect(noteZoomFromKeyEvent(key('='), true)).toBeNull()
    expect(noteZoomFromKeyEvent(key('=', { ctrlKey: true }), true)).toBeNull()
    expect(noteZoomFromKeyEvent(key('=', { metaKey: true, altKey: true }), true)).toBeNull()
    expect(noteZoomFromKeyEvent(key('=', { metaKey: true, ctrlKey: true }), true)).toBeNull()
  })

  it('ほかのキーは読まない', () => {
    expect(noteZoomFromKeyEvent(key('1', { metaKey: true }), true)).toBeNull()
    expect(noteZoomFromKeyEvent(key('w', { metaKey: true }), true)).toBeNull()
  })
})
