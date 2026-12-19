const LAST_FILE_PREFIX = 'last-file-'
const BACKUP_CONTENT_PREFIX = 'backup_content_'
const OPEN_FILE_SUFFIX = '-file'

/**
 * ウィンドウごとの localStorage のキー。閉じたウィンドウの掃除(getWindowKeys)はこの一覧から
 * 決まるので、ウィンドウごとのキーはここに足す
 */
export function windowKeys(label: string) {
  return {
    /** 次の起動でこのウィンドウに開き直すファイル */
    lastFile: `${LAST_FILE_PREFIX}${label}`,
    /** いまこのウィンドウが開いているファイル。ほかのウィンドウが同じファイルを開くときに探す */
    openFile: `${label}${OPEN_FILE_SUFFIX}`,
    backupContent: `${BACKUP_CONTENT_PREFIX}${label}`,
    backupTimestamp: `backup_timestamp_${label}`,
    backupFilePath: `backup_filepath_${label}`,
    newWindow: `new-window-${label}`,
    pendingFile: `pending-file-${label}`,
  }
}

/** 復元するウィンドウに引き継ぐサイドバーの状態 */
export const SIDEBAR_KEYS = ['open', 'root-dir', 'selected-dir', 'expanded-dirs', 'widths'] as const
export type SidebarKey = (typeof SIDEBAR_KEYS)[number]

export const sidebarKey = (label: string, key: SidebarKey): string => `mde-sidebar-${key}_${label}`

export function getWindowKeys(label: string): string[] {
  return [...Object.values(windowKeys(label)), ...SIDEBAR_KEYS.map((key) => sidebarKey(label, key))]
}

/** 保存した状態(次の起動で開くファイルかバックアップ)のあるウィンドウのラベル */
export function labelsWithSavedState(keys: Iterable<string>): Set<string> {
  const labels = new Set<string>()
  for (const key of keys) {
    if (key.startsWith(LAST_FILE_PREFIX)) labels.add(key.slice(LAST_FILE_PREFIX.length))
    if (key.startsWith(BACKUP_CONTENT_PREFIX)) labels.add(key.slice(BACKUP_CONTENT_PREFIX.length))
  }
  return labels
}

export function labelOfOpenFileKey(key: string): string | null {
  return key.endsWith(OPEN_FILE_SUFFIX) && key.length > OPEN_FILE_SUFFIX.length
    ? key.slice(0, -OPEN_FILE_SUFFIX.length)
    : null
}
