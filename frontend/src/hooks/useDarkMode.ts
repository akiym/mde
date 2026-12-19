import { useState, useEffect } from 'react'

export type ThemeMode = 'system' | 'light' | 'dark'

const THEME_KEY = 'theme_mode'

export function useDarkMode() {
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => {
    const stored = localStorage.getItem(THEME_KEY)
    return (stored as ThemeMode) || 'system'
  })

  const [systemPrefersDark, setSystemPrefersDark] = useState(
    () => window.matchMedia('(prefers-color-scheme: dark)').matches,
  )

  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
    const handler = (e: MediaQueryListEvent) => setSystemPrefersDark(e.matches)
    mediaQuery.addEventListener('change', handler)
    return () => mediaQuery.removeEventListener('change', handler)
  }, [])

  const isDark = themeMode === 'system' ? systemPrefersDark : themeMode === 'dark'

  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark')
    } else {
      document.documentElement.classList.remove('dark')
    }
  }, [isDark])

  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === THEME_KEY && e.newValue) {
        setThemeMode(e.newValue as ThemeMode)
      }
    }

    window.addEventListener('storage', handleStorageChange)
    return () => window.removeEventListener('storage', handleStorageChange)
  }, [])

  const updateThemeMode = (mode: ThemeMode) => {
    setThemeMode(mode)
    localStorage.setItem(THEME_KEY, mode)
  }

  return {
    themeMode,
    isDark,
    updateThemeMode,
  }
}
