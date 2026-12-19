import { useEffect, useState } from 'react'

export function useStoredSettings<T extends object>(storageKey: string, defaults: T) {
  const [settings, setSettings] = useState<T>(() => {
    const stored = localStorage.getItem(storageKey)
    if (stored) {
      try {
        return JSON.parse(stored)
      } catch {
        return defaults
      }
    }
    return defaults
  })

  useEffect(() => {
    localStorage.setItem(storageKey, JSON.stringify(settings))
  }, [storageKey, settings])

  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === storageKey && e.newValue) {
        try {
          setSettings(JSON.parse(e.newValue))
        } catch {
          // ignore parse error
        }
      }
    }

    window.addEventListener('storage', handleStorageChange)
    return () => window.removeEventListener('storage', handleStorageChange)
  }, [storageKey])

  const updateSettings = (patch: Partial<T>) => {
    setSettings((prev) => ({ ...prev, ...patch }))
  }

  return { settings, updateSettings }
}
