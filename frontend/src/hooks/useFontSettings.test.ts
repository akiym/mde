import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'

import { useFontSettings } from './useFontSettings'

describe('useFontSettings', () => {
  const STORAGE_KEY = 'mde-font-settings'
  const DEFAULT_SETTINGS = {
    fontFamily: '"UDEV Gothic 35JPDOC"',
    fontSize: 18,
    lineHeight: 1.3,
  }

  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    localStorage.clear()
  })

  describe('初期化', () => {
    it('localStorageに設定がない場合はデフォルト値を使用する', () => {
      const { result } = renderHook(() => useFontSettings())

      expect(result.current.settings).toEqual(DEFAULT_SETTINGS)
    })

    it('localStorageに保存された設定を読み込む', () => {
      const savedSettings = {
        fontFamily: 'Monaco',
        fontSize: 16,
        lineHeight: 1.5,
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(savedSettings))

      const { result } = renderHook(() => useFontSettings())

      expect(result.current.settings).toEqual(savedSettings)
    })

    it('localStorageに不正なJSONがある場合はデフォルト値を使用する', () => {
      localStorage.setItem(STORAGE_KEY, 'invalid json')

      const { result } = renderHook(() => useFontSettings())

      expect(result.current.settings).toEqual(DEFAULT_SETTINGS)
    })
  })

  describe('updateSettings', () => {
    it('フォントファミリーを更新できる', () => {
      const { result } = renderHook(() => useFontSettings())

      act(() => {
        result.current.updateSettings({ fontFamily: 'Menlo' })
      })

      expect(result.current.settings.fontFamily).toBe('Menlo')
      expect(result.current.settings.fontSize).toBe(DEFAULT_SETTINGS.fontSize)
      expect(result.current.settings.lineHeight).toBe(DEFAULT_SETTINGS.lineHeight)
    })

    it('フォントサイズを更新できる', () => {
      const { result } = renderHook(() => useFontSettings())

      act(() => {
        result.current.updateSettings({ fontSize: 24 })
      })

      expect(result.current.settings.fontSize).toBe(24)
    })

    it('行高さを更新できる', () => {
      const { result } = renderHook(() => useFontSettings())

      act(() => {
        result.current.updateSettings({ lineHeight: 2.0 })
      })

      expect(result.current.settings.lineHeight).toBe(2.0)
    })

    it('複数の設定を同時に更新できる', () => {
      const { result } = renderHook(() => useFontSettings())

      act(() => {
        result.current.updateSettings({
          fontFamily: 'Consolas',
          fontSize: 20,
          lineHeight: 1.8,
        })
      })

      expect(result.current.settings).toEqual({
        fontFamily: 'Consolas',
        fontSize: 20,
        lineHeight: 1.8,
      })
    })
  })

  describe('localStorage同期', () => {
    it('設定変更時にlocalStorageに保存される', () => {
      const { result } = renderHook(() => useFontSettings())

      act(() => {
        result.current.updateSettings({ fontSize: 22 })
      })

      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')
      expect(saved.fontSize).toBe(22)
    })
  })
})
