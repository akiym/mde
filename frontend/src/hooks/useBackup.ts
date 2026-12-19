import { windowKeys } from '../lib/storageKeys'
import { readBackup } from '../lib/windowRestore'

export function formatTimestamp(isoString: string): string {
  const date = new Date(isoString)
  return date.toLocaleString()
}

export function useBackup(windowLabel: string) {
  const keys = windowKeys(windowLabel)

  const saveBackup = (content: string, filePath: string | null) => {
    localStorage.setItem(keys.backupContent, content)
    localStorage.setItem(keys.backupTimestamp, new Date().toISOString())
    if (filePath) {
      localStorage.setItem(keys.backupFilePath, filePath)
    } else {
      localStorage.removeItem(keys.backupFilePath)
    }
  }

  const getBackup = () => readBackup(windowLabel, (key) => localStorage.getItem(key))

  const clearBackup = () => {
    localStorage.removeItem(keys.backupContent)
    localStorage.removeItem(keys.backupTimestamp)
    localStorage.removeItem(keys.backupFilePath)
  }

  return {
    saveBackup,
    getBackup,
    clearBackup,
    formatTimestamp,
  }
}
