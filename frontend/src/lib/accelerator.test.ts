import { describe, expect, it } from 'vitest'

import { acceleratorFromKeyEvent } from './accelerator'

const ev = (code: string, mods: Record<string, boolean> = {}) => ({
  code,
  ctrlKey: false,
  altKey: false,
  shiftKey: false,
  metaKey: false,
  isComposing: false,
  ...mods,
})

describe('acceleratorFromKeyEvent', () => {
  it('Ctrl+Shift+D を返す', () => {
    expect(acceleratorFromKeyEvent(ev('KeyD', { ctrlKey: true, shiftKey: true }), false)).toBe(
      'Ctrl+Shift+D',
    )
  })

  it('mac では Option と Cmd の名前を使い、順は Option, Cmd', () => {
    expect(acceleratorFromKeyEvent(ev('KeyN', { altKey: true, metaKey: true }), true)).toBe(
      'Option+Cmd+N',
    )
  })

  it('mac 以外では Alt と呼ぶ', () => {
    expect(acceleratorFromKeyEvent(ev('KeyN', { altKey: true, ctrlKey: true }), false)).toBe(
      'Ctrl+Alt+N',
    )
  })

  it('数字、ファンクションキー、Space を扱う', () => {
    expect(acceleratorFromKeyEvent(ev('Digit1', { ctrlKey: true, altKey: true }), false)).toBe(
      'Ctrl+Alt+1',
    )
    expect(acceleratorFromKeyEvent(ev('F5', { ctrlKey: true }), false)).toBe('Ctrl+F5')
    expect(acceleratorFromKeyEvent(ev('F12', { metaKey: true }), true)).toBe('Cmd+F12')
    expect(acceleratorFromKeyEvent(ev('Space', { ctrlKey: true, altKey: true }), true)).toBe(
      'Ctrl+Option+Space',
    )
  })

  it.each(['ShiftLeft', 'ControlLeft', 'MetaLeft', 'AltLeft'])(
    '修飾キーだけ(%s)は null',
    (code) => {
      expect(
        acceleratorFromKeyEvent(
          ev(code, { ctrlKey: true, shiftKey: true, altKey: true, metaKey: true }),
          true,
        ),
      ).toBeNull()
    },
  )

  it('修飾キー無し、Shift だけの文字キーは null', () => {
    expect(acceleratorFromKeyEvent(ev('KeyD'), false)).toBeNull()
    expect(acceleratorFromKeyEvent(ev('KeyD', { shiftKey: true }), false)).toBeNull()
  })

  it('ファンクションキー以外で修飾キーが 1 つだけなら null', () => {
    expect(acceleratorFromKeyEvent(ev('KeyW', { metaKey: true }), true)).toBeNull()
    expect(acceleratorFromKeyEvent(ev('KeyD', { ctrlKey: true }), false)).toBeNull()
    expect(acceleratorFromKeyEvent(ev('Digit1', { ctrlKey: true }), false)).toBeNull()
    expect(acceleratorFromKeyEvent(ev('KeyF', { ctrlKey: true }), false)).toBeNull()
    expect(acceleratorFromKeyEvent(ev('Space', { altKey: true }), true)).toBeNull()
  })

  it('修飾キー無しのファンクションキーは null', () => {
    expect(acceleratorFromKeyEvent(ev('F5'), false)).toBeNull()
  })

  it('mac では Cmd+Shift だけの組み合わせは null', () => {
    expect(acceleratorFromKeyEvent(ev('KeyN', { metaKey: true, shiftKey: true }), true)).toBeNull()
    expect(acceleratorFromKeyEvent(ev('F5', { metaKey: true, shiftKey: true }), true)).toBe(
      'Shift+Cmd+F5',
    )
    expect(
      acceleratorFromKeyEvent(ev('KeyN', { metaKey: true, shiftKey: true, altKey: true }), true),
    ).toBe('Option+Shift+Cmd+N')
  })

  it('mac 以外の Ctrl+Shift は使える', () => {
    expect(acceleratorFromKeyEvent(ev('KeyN', { ctrlKey: true, shiftKey: true }), false)).toBe(
      'Ctrl+Shift+N',
    )
  })

  it('IME 変換中は null', () => {
    expect(
      acceleratorFromKeyEvent(ev('KeyD', { ctrlKey: true, isComposing: true }), false),
    ).toBeNull()
  })

  it.each(['Escape', 'Enter', 'Tab', 'IntlRo', ''])('対応外の code(%j)は null', (code) => {
    expect(acceleratorFromKeyEvent(ev(code, { ctrlKey: true }), false)).toBeNull()
  })

  it('mac 以外では metaKey を修飾キーに数えない', () => {
    expect(acceleratorFromKeyEvent(ev('KeyD', { metaKey: true }), false)).toBeNull()
    expect(acceleratorFromKeyEvent(ev('KeyD', { metaKey: true, ctrlKey: true }), false)).toBeNull()
    expect(acceleratorFromKeyEvent(ev('F5', { metaKey: true }), false)).toBeNull()
  })
})
