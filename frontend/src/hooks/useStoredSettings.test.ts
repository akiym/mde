import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { useStoredSettings } from './useStoredSettings'

const KEY = 'test-settings'
const DEFAULTS = { a: 1, b: 'x' }

afterEach(() => {
  localStorage.clear()
})

describe('useStoredSettings', () => {
  it('保存が無ければ既定値を返し、既定値を書き込む', () => {
    const { result } = renderHook(() => useStoredSettings(KEY, DEFAULTS))
    expect(result.current.settings).toEqual(DEFAULTS)
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual(DEFAULTS)
  })

  it('保存済みの値を読み、更新をマージして書き戻す', () => {
    localStorage.setItem(KEY, JSON.stringify({ a: 5, b: 'y' }))
    const { result } = renderHook(() => useStoredSettings(KEY, DEFAULTS))
    expect(result.current.settings).toEqual({ a: 5, b: 'y' })
    act(() => result.current.updateSettings({ a: 9 }))
    expect(result.current.settings).toEqual({ a: 9, b: 'y' })
    expect(JSON.parse(localStorage.getItem(KEY)!)).toEqual({ a: 9, b: 'y' })
  })

  it('壊れた JSON は既定値にフォールバックする', () => {
    localStorage.setItem(KEY, '{not json')
    const { result } = renderHook(() => useStoredSettings(KEY, DEFAULTS))
    expect(result.current.settings).toEqual(DEFAULTS)
  })

  it('他ウィンドウの storage イベントで同期する', () => {
    const { result } = renderHook(() => useStoredSettings(KEY, DEFAULTS))
    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', { key: KEY, newValue: JSON.stringify({ a: 2, b: 'z' }) }),
      )
    })
    expect(result.current.settings).toEqual({ a: 2, b: 'z' })
  })

  it('別のキーや壊れた newValue は無視する', () => {
    const { result } = renderHook(() => useStoredSettings(KEY, DEFAULTS))
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: 'other', newValue: '{"a":7}' }))
      window.dispatchEvent(new StorageEvent('storage', { key: KEY, newValue: '{bad' }))
    })
    expect(result.current.settings).toEqual(DEFAULTS)
  })
})
