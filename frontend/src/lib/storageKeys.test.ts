import { describe, expect, it } from 'vitest'

import { getWindowKeys, labelOfOpenFileKey, labelsWithSavedState } from './storageKeys'

describe('labelsWithSavedState', () => {
  it('次の起動で開くファイルかバックアップのあるウィンドウのラベルを集める', () => {
    const keys = [
      'last-file-main',
      'backup_content_window-1',
      'backup_timestamp_window-2',
      'main-file',
      'themeMode',
    ]
    expect([...labelsWithSavedState(keys)]).toEqual(['main', 'window-1'])
  })
})

describe('labelOfOpenFileKey', () => {
  it('開いているファイルのキーからウィンドウのラベルを取り出す', () => {
    expect(labelOfOpenFileKey('window-1-file')).toBe('window-1')
    expect(labelOfOpenFileKey('main-file')).toBe('main')
  })

  it('ほかのキーは null', () => {
    expect(labelOfOpenFileKey('last-file-main')).toBeNull()
    expect(labelOfOpenFileKey('pending-file-window-1')).toBeNull()
    expect(labelOfOpenFileKey('-file')).toBeNull()
  })
})

describe('getWindowKeys', () => {
  it('ウィンドウに関連するすべてのキーを返す', () => {
    const keys = getWindowKeys('window-1')
    expect(keys).toContain('last-file-window-1')
    expect(keys).toContain('backup_content_window-1')
    expect(keys).toContain('backup_timestamp_window-1')
    expect(keys).toContain('backup_filepath_window-1')
    expect(keys).toContain('window-1-file')
    expect(keys).toContain('new-window-window-1')
    expect(keys).toContain('pending-file-window-1')
    expect(keys).toContain('mde-sidebar-open_window-1')
    expect(keys).toContain('mde-sidebar-root-dir_window-1')
    expect(keys).toContain('mde-sidebar-selected-dir_window-1')
    expect(keys).toContain('mde-sidebar-expanded-dirs_window-1')
    expect(keys).toContain('mde-sidebar-widths_window-1')
    expect(keys).toHaveLength(12)
  })
})
