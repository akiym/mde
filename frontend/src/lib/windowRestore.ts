import {
  getWindowKeys,
  labelsWithSavedState,
  SIDEBAR_KEYS,
  sidebarKey,
  windowKeys,
} from './storageKeys'

export interface BackupData {
  content: string
  timestamp: string
  filePath: string | null
}

export interface WindowSnapshot {
  label: string
  filePath: string | null
  backup: BackupData | null
}

export function readBackup(
  label: string,
  getItem: (key: string) => string | null,
): BackupData | null {
  const keys = windowKeys(label)
  const content = getItem(keys.backupContent)
  const timestamp = getItem(keys.backupTimestamp)
  if (content === null || timestamp === null) return null
  return { content, timestamp, filePath: getItem(keys.backupFilePath) }
}

export interface RestorationAction {
  sourceLabel: string
  filePath: string | null
  backup: BackupData | null
}

export function collectSavedWindows(
  currentWindowLabel: string,
  allKeys: string[],
  getItem: (key: string) => string | null,
): { current: WindowSnapshot; others: WindowSnapshot[] } {
  const snapshots: WindowSnapshot[] = []
  for (const label of labelsWithSavedState(allKeys)) {
    snapshots.push({
      label,
      filePath: getItem(windowKeys(label).lastFile),
      backup: readBackup(label, getItem),
    })
  }

  const current = snapshots.find((s) => s.label === currentWindowLabel) || {
    label: currentWindowLabel,
    filePath: null,
    backup: null,
  }
  const others = snapshots.filter((s) => s.label !== currentWindowLabel)

  return { current, others }
}

export function planRestoration(
  others: WindowSnapshot[],
  excludeFilePaths: Set<string>,
): RestorationAction[] {
  const actions: RestorationAction[] = []
  const restoredFiles = new Set(excludeFilePaths)

  for (const window of others) {
    if (window.backup) {
      const effectiveFilePath = window.filePath || window.backup.filePath
      if (effectiveFilePath && restoredFiles.has(effectiveFilePath)) {
        continue
      }
      actions.push({
        sourceLabel: window.label,
        filePath: window.filePath,
        backup: window.backup,
      })
      if (effectiveFilePath) restoredFiles.add(effectiveFilePath)
    } else if (window.filePath && !restoredFiles.has(window.filePath)) {
      restoredFiles.add(window.filePath)
      actions.push({
        sourceLabel: window.label,
        filePath: window.filePath,
        backup: null,
      })
    }
  }

  return actions
}

export function prepareNewWindowStorage(
  newLabel: string,
  action: RestorationAction,
  getItem: (key: string) => string | null,
  setItem: (key: string, value: string) => void,
): void {
  const keys = windowKeys(newLabel)
  setItem(keys.newWindow, 'true')

  if (action.filePath) {
    setItem(keys.pendingFile, action.filePath)
  }

  if (action.backup) {
    setItem(keys.backupContent, action.backup.content)
    setItem(keys.backupTimestamp, action.backup.timestamp)
    if (action.backup.filePath) {
      setItem(keys.backupFilePath, action.backup.filePath)
    }
  }

  for (const key of SIDEBAR_KEYS) {
    const value = getItem(sidebarKey(action.sourceLabel, key))
    if (value) {
      setItem(sidebarKey(newLabel, key), value)
    }
  }
}

export type BackupResolution =
  | { action: 'restore-with-path'; content: string; filePath: string }
  | { action: 'restore-content'; content: string }
  | { action: 'discard' }

export function resolveBackupForPendingFile(
  pendingFile: string,
  fileContent: string | null,
  backup: BackupData | null,
): BackupResolution {
  if (!backup || backup.filePath !== pendingFile) {
    return { action: 'discard' }
  }

  if (fileContent === null) {
    return { action: 'restore-with-path', content: backup.content, filePath: pendingFile }
  }

  if (fileContent !== backup.content) {
    return { action: 'restore-content', content: backup.content }
  }

  return { action: 'discard' }
}

export function cleanupOldWindows(labels: string[], removeItem: (key: string) => void): void {
  for (const label of labels) {
    for (const key of getWindowKeys(label)) {
      removeItem(key)
    }
  }
}
