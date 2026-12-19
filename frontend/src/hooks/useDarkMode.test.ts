import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

import { useDarkMode } from './useDarkMode'

describe('useDarkMode', () => {
  const THEME_KEY = 'theme_mode'
  let matchMediaListeners: Map<string, (() => void)[]>
  let matchMediaMatches: boolean

  const createMockMatchMedia = () => {
    matchMediaListeners = new Map()
    return vi.fn().mockImplementation((query: string) => ({
      matches: matchMediaMatches,
      media: query,
      addEventListener: vi.fn((event: string, listener: () => void) => {
        const key = `${query}:${event}`
        if (!matchMediaListeners.has(key)) {
          matchMediaListeners.set(key, [])
        }
        matchMediaListeners.get(key)!.push(listener)
      }),
      removeEventListener: vi.fn((event: string, listener: () => void) => {
        const key = `${query}:${event}`
        const listeners = matchMediaListeners.get(key) || []
        const index = listeners.indexOf(listener)
        if (index > -1) {
          listeners.splice(index, 1)
        }
      }),
    }))
  }

  beforeEach(() => {
    localStorage.clear()
    document.documentElement.classList.remove('dark')
    matchMediaMatches = false
    window.matchMedia = createMockMatchMedia()
  })

  afterEach(() => {
    localStorage.clear()
    document.documentElement.classList.remove('dark')
    vi.restoreAllMocks()
  })

  describe('初期化', () => {
    it('localStorageに設定がない場合はsystemを使用する', () => {
      const { result } = renderHook(() => useDarkMode())

      expect(result.current.themeMode).toBe('system')
    })

    it('localStorageに保存された設定を読み込む', () => {
      localStorage.setItem(THEME_KEY, 'dark')

      const { result } = renderHook(() => useDarkMode())

      expect(result.current.themeMode).toBe('dark')
    })

    it('darkモードの場合isDarkがtrueになる', () => {
      localStorage.setItem(THEME_KEY, 'dark')

      const { result } = renderHook(() => useDarkMode())

      expect(result.current.isDark).toBe(true)
    })

    it('lightモードの場合isDarkがfalseになる', () => {
      localStorage.setItem(THEME_KEY, 'light')

      const { result } = renderHook(() => useDarkMode())

      expect(result.current.isDark).toBe(false)
    })

    it('systemモードでシステムがダークの場合isDarkがtrueになる', () => {
      matchMediaMatches = true
      window.matchMedia = createMockMatchMedia()

      const { result } = renderHook(() => useDarkMode())

      expect(result.current.themeMode).toBe('system')
      expect(result.current.isDark).toBe(true)
    })

    it('systemモードでシステムがライトの場合isDarkがfalseになる', () => {
      matchMediaMatches = false
      window.matchMedia = createMockMatchMedia()

      const { result } = renderHook(() => useDarkMode())

      expect(result.current.themeMode).toBe('system')
      expect(result.current.isDark).toBe(false)
    })
  })

  describe('updateThemeMode', () => {
    it('テーマモードをdarkに変更できる', () => {
      const { result } = renderHook(() => useDarkMode())

      act(() => {
        result.current.updateThemeMode('dark')
      })

      expect(result.current.themeMode).toBe('dark')
      expect(result.current.isDark).toBe(true)
      expect(localStorage.getItem(THEME_KEY)).toBe('dark')
    })

    it('テーマモードをlightに変更できる', () => {
      localStorage.setItem(THEME_KEY, 'dark')
      const { result } = renderHook(() => useDarkMode())

      act(() => {
        result.current.updateThemeMode('light')
      })

      expect(result.current.themeMode).toBe('light')
      expect(result.current.isDark).toBe(false)
      expect(localStorage.getItem(THEME_KEY)).toBe('light')
    })

    it('テーマモードをsystemに変更できる', () => {
      localStorage.setItem(THEME_KEY, 'dark')
      const { result } = renderHook(() => useDarkMode())

      act(() => {
        result.current.updateThemeMode('system')
      })

      expect(result.current.themeMode).toBe('system')
      expect(localStorage.getItem(THEME_KEY)).toBe('system')
    })
  })

  describe('DOMクラス管理', () => {
    it('darkモードではdarkクラスが追加される', () => {
      const { result } = renderHook(() => useDarkMode())

      act(() => {
        result.current.updateThemeMode('dark')
      })

      expect(document.documentElement.classList.contains('dark')).toBe(true)
    })

    it('lightモードではdarkクラスが削除される', () => {
      document.documentElement.classList.add('dark')
      const { result } = renderHook(() => useDarkMode())

      act(() => {
        result.current.updateThemeMode('light')
      })

      expect(document.documentElement.classList.contains('dark')).toBe(false)
    })
  })
})
