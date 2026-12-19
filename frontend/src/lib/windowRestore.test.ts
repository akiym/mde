import { describe, it, expect, beforeEach } from 'vitest'

import { getWindowKeys } from './storageKeys'
import {
  collectSavedWindows,
  planRestoration,
  prepareNewWindowStorage,
  cleanupOldWindows,
  resolveBackupForPendingFile,
} from './windowRestore'

function getLocalStorageKeys(): string[] {
  const keys: string[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (key) keys.push(key)
  }
  return keys
}

beforeEach(() => {
  localStorage.clear()
})

describe('collectSavedWindows', () => {
  it('空のストレージでは空の結果を返す', () => {
    const { current, others } = collectSavedWindows('main', [], () => null)
    expect(current).toEqual({ label: 'main', filePath: null, backup: null })
    expect(others).toEqual([])
  })

  it('現在のウィンドウのデータのみがある場合', () => {
    localStorage.setItem('last-file-main', '/path/A.md')
    const keys = getLocalStorageKeys()
    const { current, others } = collectSavedWindows('main', keys, (k) => localStorage.getItem(k))
    expect(current.filePath).toBe('/path/A.md')
    expect(current.backup).toBeNull()
    expect(others).toEqual([])
  })

  it('last-file のみのウィンドウを検出する', () => {
    localStorage.setItem('last-file-main', '/path/A.md')
    localStorage.setItem('last-file-window-1', '/path/B.md')
    const keys = getLocalStorageKeys()
    const { current, others } = collectSavedWindows('main', keys, (k) => localStorage.getItem(k))
    expect(current.filePath).toBe('/path/A.md')
    expect(others).toHaveLength(1)
    expect(others[0].label).toBe('window-1')
    expect(others[0].filePath).toBe('/path/B.md')
    expect(others[0].backup).toBeNull()
  })

  it('backup_content のみのウィンドウ（無題ファイル）を検出する', () => {
    localStorage.setItem('backup_content_window-1', 'unsaved content')
    localStorage.setItem('backup_timestamp_window-1', '2024-01-01T00:00:00.000Z')
    const keys = getLocalStorageKeys()
    const { others } = collectSavedWindows('main', keys, (k) => localStorage.getItem(k))
    expect(others).toHaveLength(1)
    expect(others[0].label).toBe('window-1')
    expect(others[0].filePath).toBeNull()
    expect(others[0].backup).toEqual({
      content: 'unsaved content',
      timestamp: '2024-01-01T00:00:00.000Z',
      filePath: null,
    })
  })

  it('last-file とバックアップの両方があるウィンドウを検出する', () => {
    localStorage.setItem('last-file-window-1', '/path/B.md')
    localStorage.setItem('backup_content_window-1', 'modified content')
    localStorage.setItem('backup_timestamp_window-1', '2024-01-01T00:00:00.000Z')
    localStorage.setItem('backup_filepath_window-1', '/path/B.md')
    const keys = getLocalStorageKeys()
    const { others } = collectSavedWindows('main', keys, (k) => localStorage.getItem(k))
    expect(others).toHaveLength(1)
    expect(others[0].filePath).toBe('/path/B.md')
    expect(others[0].backup).toEqual({
      content: 'modified content',
      timestamp: '2024-01-01T00:00:00.000Z',
      filePath: '/path/B.md',
    })
  })

  it('backup_content のみでタイムスタンプがない場合はバックアップなし', () => {
    localStorage.setItem('backup_content_window-1', 'content')
    const keys = getLocalStorageKeys()
    const { others } = collectSavedWindows('main', keys, (k) => localStorage.getItem(k))
    expect(others).toHaveLength(1)
    expect(others[0].backup).toBeNull()
  })

  it('複数のウィンドウを正しく分類する', () => {
    localStorage.setItem('last-file-main', '/path/A.md')
    localStorage.setItem('last-file-window-1', '/path/B.md')
    localStorage.setItem('backup_content_window-2', 'untitled')
    localStorage.setItem('backup_timestamp_window-2', '2024-01-01T00:00:00.000Z')
    localStorage.setItem('last-file-window-3', '/path/C.md')
    localStorage.setItem('backup_content_window-3', 'edited C')
    localStorage.setItem('backup_timestamp_window-3', '2024-01-01T00:00:00.000Z')
    localStorage.setItem('backup_filepath_window-3', '/path/C.md')
    const keys = getLocalStorageKeys()
    const { current, others } = collectSavedWindows('main', keys, (k) => localStorage.getItem(k))
    expect(current.filePath).toBe('/path/A.md')
    expect(others).toHaveLength(3)
    const labels = others.map((o) => o.label).sort()
    expect(labels).toEqual(['window-1', 'window-2', 'window-3'])
  })

  it('関係のないキーは無視する', () => {
    localStorage.setItem('mde-sidebar-open_window-1', 'true')
    localStorage.setItem('some-random-key', 'value')
    localStorage.setItem('window-1-file', '/path/B.md')
    const keys = getLocalStorageKeys()
    const { others } = collectSavedWindows('main', keys, (k) => localStorage.getItem(k))
    expect(others).toEqual([])
  })
})

describe('planRestoration', () => {
  it('空の場合は空の配列を返す', () => {
    const actions = planRestoration([], new Set())
    expect(actions).toEqual([])
  })

  it('バックアップなし・ファイルパスありのウィンドウを復元する', () => {
    const others = [{ label: 'window-1', filePath: '/path/B.md', backup: null }]
    const actions = planRestoration(others, new Set())
    expect(actions).toHaveLength(1)
    expect(actions[0]).toEqual({
      sourceLabel: 'window-1',
      filePath: '/path/B.md',
      backup: null,
    })
  })

  it('バックアップありのウィンドウを復元する', () => {
    const backup = {
      content: 'modified',
      timestamp: '2024-01-01T00:00:00.000Z',
      filePath: '/path/B.md',
    }
    const others = [{ label: 'window-1', filePath: '/path/B.md', backup }]
    const actions = planRestoration(others, new Set())
    expect(actions).toHaveLength(1)
    expect(actions[0].backup).toEqual(backup)
  })

  it('無題ファイル（バックアップのみ）のウィンドウを復元する', () => {
    const backup = {
      content: 'untitled content',
      timestamp: '2024-01-01T00:00:00.000Z',
      filePath: null,
    }
    const others = [{ label: 'window-1', filePath: null, backup }]
    const actions = planRestoration(others, new Set())
    expect(actions).toHaveLength(1)
    expect(actions[0].filePath).toBeNull()
    expect(actions[0].backup).toEqual(backup)
  })

  it('excludeFilePathsに含まれるファイルはスキップする（バックアップなし）', () => {
    const others = [{ label: 'window-1', filePath: '/path/A.md', backup: null }]
    const actions = planRestoration(others, new Set(['/path/A.md']))
    expect(actions).toEqual([])
  })

  it('excludeFilePathsに含まれるファイルはスキップする（バックアップあり）', () => {
    const backup = {
      content: 'content',
      timestamp: '2024-01-01T00:00:00.000Z',
      filePath: '/path/A.md',
    }
    const others = [{ label: 'window-1', filePath: '/path/A.md', backup }]
    const actions = planRestoration(others, new Set(['/path/A.md']))
    expect(actions).toEqual([])
  })

  it('同じファイルパスを持つ複数のウィンドウは最初のもののみ復元する', () => {
    const others = [
      { label: 'window-1', filePath: '/path/B.md', backup: null },
      { label: 'window-2', filePath: '/path/B.md', backup: null },
    ]
    const actions = planRestoration(others, new Set())
    expect(actions).toHaveLength(1)
    expect(actions[0].sourceLabel).toBe('window-1')
  })

  it('ファイルパスなし・バックアップなしのウィンドウはスキップする', () => {
    const others = [{ label: 'window-1', filePath: null, backup: null }]
    const actions = planRestoration(others, new Set())
    expect(actions).toEqual([])
  })

  it('last-fileがなくてもbackup.filePathが既に復元済みならスキップする', () => {
    const backup = {
      content: 'content of A',
      timestamp: '2024-01-01T00:00:00.000Z',
      filePath: '/path/A.md',
    }
    const others = [{ label: 'window-1', filePath: null, backup }]
    const actions = planRestoration(others, new Set(['/path/A.md']))
    expect(actions).toEqual([])
  })

  it('last-fileがなくてもbackup.filePathで重複を検出する', () => {
    const backup1 = {
      content: 'content 1',
      timestamp: '2024-01-01T00:00:00.000Z',
      filePath: '/path/B.md',
    }
    const backup2 = {
      content: 'content 2',
      timestamp: '2024-01-01T00:00:00.000Z',
      filePath: '/path/B.md',
    }
    const others = [
      { label: 'window-1', filePath: null, backup: backup1 },
      { label: 'window-2', filePath: null, backup: backup2 },
    ]
    const actions = planRestoration(others, new Set())
    expect(actions).toHaveLength(1)
    expect(actions[0].sourceLabel).toBe('window-1')
  })

  it('混在するウィンドウを正しく処理する', () => {
    const backup = {
      content: 'edited',
      timestamp: '2024-01-01T00:00:00.000Z',
      filePath: '/path/C.md',
    }
    const others = [
      { label: 'window-1', filePath: '/path/B.md', backup: null },
      {
        label: 'window-2',
        filePath: null,
        backup: { content: 'untitled', timestamp: '2024-01-01T00:00:00.000Z', filePath: null },
      },
      { label: 'window-3', filePath: '/path/C.md', backup },
      { label: 'window-4', filePath: '/path/B.md', backup: null },
    ]
    const actions = planRestoration(others, new Set(['/path/A.md']))
    expect(actions).toHaveLength(3)
    expect(actions.map((a) => a.sourceLabel)).toEqual(['window-1', 'window-2', 'window-3'])
  })
})

describe('prepareNewWindowStorage', () => {
  it('バックアップありの場合はバックアップとpending-fileの両方を設定する', () => {
    const action = {
      sourceLabel: 'window-1',
      filePath: '/path/B.md',
      backup: {
        content: 'modified content',
        timestamp: '2024-01-01T00:00:00.000Z',
        filePath: '/path/B.md',
      },
    }
    prepareNewWindowStorage(
      'window-new',
      action,
      (k) => localStorage.getItem(k),
      (k, v) => localStorage.setItem(k, v),
    )
    expect(localStorage.getItem('new-window-window-new')).toBe('true')
    expect(localStorage.getItem('backup_content_window-new')).toBe('modified content')
    expect(localStorage.getItem('backup_timestamp_window-new')).toBe('2024-01-01T00:00:00.000Z')
    expect(localStorage.getItem('backup_filepath_window-new')).toBe('/path/B.md')
    expect(localStorage.getItem('pending-file-window-new')).toBe('/path/B.md')
  })

  it('バックアップなし・ファイルパスありの場合はpending-fileを設定する', () => {
    const action = {
      sourceLabel: 'window-1',
      filePath: '/path/B.md',
      backup: null,
    }
    prepareNewWindowStorage(
      'window-new',
      action,
      (k) => localStorage.getItem(k),
      (k, v) => localStorage.setItem(k, v),
    )
    expect(localStorage.getItem('new-window-window-new')).toBe('true')
    expect(localStorage.getItem('pending-file-window-new')).toBe('/path/B.md')
    expect(localStorage.getItem('backup_content_window-new')).toBeNull()
  })

  it('バックアップのfilePathがnullの場合はbackup_filepathを設定しない', () => {
    const action = {
      sourceLabel: 'window-1',
      filePath: null,
      backup: {
        content: 'untitled',
        timestamp: '2024-01-01T00:00:00.000Z',
        filePath: null,
      },
    }
    prepareNewWindowStorage(
      'window-new',
      action,
      (k) => localStorage.getItem(k),
      (k, v) => localStorage.setItem(k, v),
    )
    expect(localStorage.getItem('backup_filepath_window-new')).toBeNull()
    expect(localStorage.getItem('pending-file-window-new')).toBeNull()
  })

  it('サイドバーの状態をコピーする', () => {
    localStorage.setItem('mde-sidebar-open_window-1', 'true')
    localStorage.setItem('mde-sidebar-root-dir_window-1', '/path/to/dir')
    localStorage.setItem('mde-sidebar-selected-dir_window-1', '/path/to/dir/sub')
    localStorage.setItem('mde-sidebar-expanded-dirs_window-1', '["a","b"]')
    const action = {
      sourceLabel: 'window-1',
      filePath: '/path/B.md',
      backup: null,
    }
    prepareNewWindowStorage(
      'window-new',
      action,
      (k) => localStorage.getItem(k),
      (k, v) => localStorage.setItem(k, v),
    )
    expect(localStorage.getItem('mde-sidebar-open_window-new')).toBe('true')
    expect(localStorage.getItem('mde-sidebar-root-dir_window-new')).toBe('/path/to/dir')
    expect(localStorage.getItem('mde-sidebar-selected-dir_window-new')).toBe('/path/to/dir/sub')
    expect(localStorage.getItem('mde-sidebar-expanded-dirs_window-new')).toBe('["a","b"]')
  })

  it('サイドバーの状態がない場合はコピーしない', () => {
    const action = {
      sourceLabel: 'window-1',
      filePath: '/path/B.md',
      backup: null,
    }
    prepareNewWindowStorage(
      'window-new',
      action,
      (k) => localStorage.getItem(k),
      (k, v) => localStorage.setItem(k, v),
    )
    expect(localStorage.getItem('mde-sidebar-open_window-new')).toBeNull()
  })

  it('サイドバーの幅も引き継ぐ', () => {
    localStorage.setItem('mde-sidebar-widths_window-1', '{"directories":200,"files":300}')
    prepareNewWindowStorage(
      'window-new',
      { sourceLabel: 'window-1', filePath: '/path/B.md', backup: null },
      (k) => localStorage.getItem(k),
      (k, v) => localStorage.setItem(k, v),
    )
    expect(localStorage.getItem('mde-sidebar-widths_window-new')).toBe(
      '{"directories":200,"files":300}',
    )
  })
})

describe('cleanupOldWindows', () => {
  it('指定したラベルのウィンドウに関連するすべてのキーを削除する', () => {
    localStorage.setItem('last-file-window-1', '/path/B.md')
    localStorage.setItem('backup_content_window-1', 'content')
    localStorage.setItem('backup_timestamp_window-1', 'timestamp')
    localStorage.setItem('backup_filepath_window-1', '/path/B.md')
    localStorage.setItem('window-1-file', '/path/B.md')
    localStorage.setItem('mde-sidebar-open_window-1', 'true')

    localStorage.setItem('last-file-main', '/path/A.md')

    cleanupOldWindows(['window-1'], (k) => localStorage.removeItem(k))

    for (const key of getWindowKeys('window-1')) {
      expect(localStorage.getItem(key)).toBeNull()
    }
    expect(localStorage.getItem('last-file-main')).toBe('/path/A.md')
  })

  it('複数のウィンドウを一度にクリーンアップする', () => {
    localStorage.setItem('last-file-window-1', '/path/B.md')
    localStorage.setItem('last-file-window-2', '/path/C.md')
    localStorage.setItem('backup_content_window-2', 'content')

    cleanupOldWindows(['window-1', 'window-2'], (k) => localStorage.removeItem(k))

    expect(localStorage.getItem('last-file-window-1')).toBeNull()
    expect(localStorage.getItem('last-file-window-2')).toBeNull()
    expect(localStorage.getItem('backup_content_window-2')).toBeNull()
  })
})

describe('統合テスト: 復元シナリオ', () => {
  it('正常終了後: editedでないファイルのウィンドウを復元する', () => {
    localStorage.setItem('last-file-main', '/path/A.md')
    localStorage.setItem('last-file-window-1', '/path/B.md')
    localStorage.setItem('last-file-window-2', '/path/C.md')
    const keys = getLocalStorageKeys()
    const { others } = collectSavedWindows('main', keys, (k) => localStorage.getItem(k))
    const actions = planRestoration(others, new Set(['/path/A.md']))
    expect(actions).toHaveLength(2)
    expect(actions[0]).toEqual({
      sourceLabel: 'window-1',
      filePath: '/path/B.md',
      backup: null,
    })
    expect(actions[1]).toEqual({
      sourceLabel: 'window-2',
      filePath: '/path/C.md',
      backup: null,
    })

    for (const action of actions) {
      prepareNewWindowStorage(
        `new-${action.sourceLabel}`,
        action,
        (k) => localStorage.getItem(k),
        (k, v) => localStorage.setItem(k, v),
      )
    }

    expect(localStorage.getItem('pending-file-new-window-1')).toBe('/path/B.md')
    expect(localStorage.getItem('pending-file-new-window-2')).toBe('/path/C.md')
    expect(localStorage.getItem('backup_content_new-window-1')).toBeNull()
    expect(localStorage.getItem('backup_content_new-window-2')).toBeNull()
  })

  it('強制終了後: editedでないファイルのバックアップがファイルと同一の場合', () => {
    localStorage.setItem('last-file-main', '/path/A.md')
    localStorage.setItem('backup_content_main', 'content of A')
    localStorage.setItem('backup_timestamp_main', '2024-01-01T00:00:00.000Z')
    localStorage.setItem('backup_filepath_main', '/path/A.md')
    localStorage.setItem('last-file-window-1', '/path/B.md')
    localStorage.setItem('backup_content_window-1', 'content of B')
    localStorage.setItem('backup_timestamp_window-1', '2024-01-01T00:00:00.000Z')
    localStorage.setItem('backup_filepath_window-1', '/path/B.md')
    const keys = getLocalStorageKeys()
    const { current, others } = collectSavedWindows('main', keys, (k) => localStorage.getItem(k))

    expect(current.backup).not.toBeNull()
    expect(current.backup!.content).toBe('content of A')

    const actions = planRestoration(others, new Set(['/path/A.md']))
    expect(actions).toHaveLength(1)
    expect(actions[0].backup).not.toBeNull()
    expect(actions[0].backup!.content).toBe('content of B')

    prepareNewWindowStorage(
      'window-new',
      actions[0],
      (k) => localStorage.getItem(k),
      (k, v) => localStorage.setItem(k, v),
    )

    expect(localStorage.getItem('backup_content_window-new')).toBe('content of B')
    expect(localStorage.getItem('pending-file-window-new')).toBe('/path/B.md')
  })

  it('強制終了後: editedなファイルと未保存のファイルが混在', () => {
    localStorage.setItem('last-file-main', '/path/A.md')
    localStorage.setItem('backup_content_main', 'edited A')
    localStorage.setItem('backup_timestamp_main', '2024-01-01T00:00:00.000Z')
    localStorage.setItem('backup_filepath_main', '/path/A.md')

    localStorage.setItem('last-file-window-1', '/path/B.md')

    localStorage.setItem('backup_content_window-2', 'untitled content')
    localStorage.setItem('backup_timestamp_window-2', '2024-01-01T00:00:00.000Z')

    localStorage.setItem('last-file-window-3', '/path/C.md')
    localStorage.setItem('backup_content_window-3', 'edited C')
    localStorage.setItem('backup_timestamp_window-3', '2024-01-01T00:00:00.000Z')
    localStorage.setItem('backup_filepath_window-3', '/path/C.md')

    const keys = getLocalStorageKeys()
    const { others } = collectSavedWindows('main', keys, (k) => localStorage.getItem(k))
    const actions = planRestoration(others, new Set(['/path/A.md']))

    expect(actions).toHaveLength(3)

    const window1Action = actions.find((a) => a.sourceLabel === 'window-1')!
    expect(window1Action.filePath).toBe('/path/B.md')
    expect(window1Action.backup).toBeNull()

    const window2Action = actions.find((a) => a.sourceLabel === 'window-2')!
    expect(window2Action.filePath).toBeNull()
    expect(window2Action.backup!.content).toBe('untitled content')

    const window3Action = actions.find((a) => a.sourceLabel === 'window-3')!
    expect(window3Action.filePath).toBe('/path/C.md')
    expect(window3Action.backup!.content).toBe('edited C')
  })

  it('クリーンアップ後は古いウィンドウのキーが残らない', () => {
    localStorage.setItem('last-file-window-1', '/path/B.md')
    localStorage.setItem('backup_content_window-1', 'content')
    localStorage.setItem('backup_timestamp_window-1', 'ts')
    localStorage.setItem('mde-sidebar-open_window-1', 'true')
    localStorage.setItem('last-file-main', '/path/A.md')

    const keys = getLocalStorageKeys()
    const { others } = collectSavedWindows('main', keys, (k) => localStorage.getItem(k))
    cleanupOldWindows(
      others.map((w) => w.label),
      (k) => localStorage.removeItem(k),
    )

    expect(localStorage.getItem('last-file-window-1')).toBeNull()
    expect(localStorage.getItem('backup_content_window-1')).toBeNull()
    expect(localStorage.getItem('mde-sidebar-open_window-1')).toBeNull()
    expect(localStorage.getItem('last-file-main')).toBe('/path/A.md')
  })

  it('正常に閉じたウィンドウ（last-file削除済み）は復元されない', () => {
    localStorage.setItem('last-file-main', '/path/A.md')
    localStorage.setItem('last-file-window-1', '/path/B.md')
    localStorage.setItem('last-file-window-2', '/path/C.md')

    // window-1を正常に閉じた: last-fileとbackupが削除される
    localStorage.removeItem('last-file-window-1')

    const keys = getLocalStorageKeys()
    const { others } = collectSavedWindows('main', keys, (k) => localStorage.getItem(k))
    const actions = planRestoration(others, new Set(['/path/A.md']))

    expect(actions).toHaveLength(1)
    expect(actions[0].filePath).toBe('/path/C.md')
  })

  it('正常に閉じたウィンドウのbackup残骸があっても復元されない', () => {
    localStorage.setItem('last-file-main', '/path/A.md')
    // window-1: last-fileは削除されたがbackup_filepathだけ残っている
    localStorage.setItem('backup_filepath_window-1', '/path/B.md')
    // window-1のlast-fileもbackup_contentもないので検出されない

    const keys = getLocalStorageKeys()
    const { others } = collectSavedWindows('main', keys, (k) => localStorage.getItem(k))
    expect(others).toHaveLength(0)
  })

  it('強制終了後の完全な復元フロー: prepare → cleanup → 新ウィンドウのデータが生存', () => {
    localStorage.setItem('last-file-main', '/path/A.md')
    localStorage.setItem('backup_content_main', 'content A')
    localStorage.setItem('backup_timestamp_main', '2024-01-01T00:00:00.000Z')
    localStorage.setItem('backup_filepath_main', '/path/A.md')
    localStorage.setItem('last-file-window-1', '/path/B.md')
    localStorage.setItem('backup_content_window-1', 'content B')
    localStorage.setItem('backup_timestamp_window-1', '2024-01-01T00:00:00.000Z')
    localStorage.setItem('backup_filepath_window-1', '/path/B.md')
    localStorage.setItem('mde-sidebar-open_window-1', 'true')
    localStorage.setItem('mde-sidebar-root-dir_window-1', '/project')

    const getItem = (k: string) => localStorage.getItem(k)
    const setItem = (k: string, v: string) => localStorage.setItem(k, v)
    const removeItem = (k: string) => localStorage.removeItem(k)

    const keys = getLocalStorageKeys()
    const { others } = collectSavedWindows('main', keys, getItem)
    const actions = planRestoration(others, new Set(['/path/A.md']))

    expect(actions).toHaveLength(1)

    const newLabel = 'window-new-1'
    prepareNewWindowStorage(newLabel, actions[0], getItem, setItem)

    // 古いウィンドウをクリーンアップ
    cleanupOldWindows(
      others.map((w) => w.label),
      removeItem,
    )

    // 古いウィンドウのデータは削除されている
    expect(localStorage.getItem('last-file-window-1')).toBeNull()
    expect(localStorage.getItem('backup_content_window-1')).toBeNull()
    expect(localStorage.getItem('mde-sidebar-open_window-1')).toBeNull()

    // 新しいウィンドウのデータは生存している
    expect(localStorage.getItem(`new-window-${newLabel}`)).toBe('true')
    expect(localStorage.getItem(`pending-file-${newLabel}`)).toBe('/path/B.md')
    expect(localStorage.getItem(`backup_content_${newLabel}`)).toBe('content B')
    expect(localStorage.getItem(`backup_timestamp_${newLabel}`)).toBe('2024-01-01T00:00:00.000Z')
    expect(localStorage.getItem(`backup_filepath_${newLabel}`)).toBe('/path/B.md')
    expect(localStorage.getItem(`mde-sidebar-open_${newLabel}`)).toBe('true')
    expect(localStorage.getItem(`mde-sidebar-root-dir_${newLabel}`)).toBe('/project')

    // mainのデータは残っている
    expect(localStorage.getItem('last-file-main')).toBe('/path/A.md')
    expect(localStorage.getItem('backup_content_main')).toBe('content A')
  })

  it('一部のウィンドウを閉じた後に強制終了: 閉じたウィンドウは復元されない', () => {
    localStorage.setItem('last-file-main', '/path/A.md')
    localStorage.setItem('backup_content_main', 'content A')
    localStorage.setItem('backup_timestamp_main', '2024-01-01T00:00:00.000Z')
    localStorage.setItem('backup_filepath_main', '/path/A.md')

    // window-1: 正常に閉じた（last-fileとbackupが削除された）
    // → 何も残っていない

    // window-2: まだ開いている
    localStorage.setItem('last-file-window-2', '/path/C.md')
    localStorage.setItem('backup_content_window-2', 'content C')
    localStorage.setItem('backup_timestamp_window-2', '2024-01-01T00:00:00.000Z')
    localStorage.setItem('backup_filepath_window-2', '/path/C.md')

    const keys = getLocalStorageKeys()
    const { others } = collectSavedWindows('main', keys, (k) => localStorage.getItem(k))
    const actions = planRestoration(others, new Set(['/path/A.md']))

    // window-1は検出されず、window-2のみ復元される
    expect(actions).toHaveLength(1)
    expect(actions[0].filePath).toBe('/path/C.md')
  })
})

describe('resolveBackupForPendingFile', () => {
  it('backupがnullの場合はdiscard', () => {
    const result = resolveBackupForPendingFile('/path/B.md', 'file content', null)
    expect(result.action).toBe('discard')
  })

  it('ファイル読み込み成功 + backup内容が一致 → discard', () => {
    const backup = {
      content: 'same content',
      timestamp: '2024-01-01T00:00:00.000Z',
      filePath: '/path/B.md',
    }
    const result = resolveBackupForPendingFile('/path/B.md', 'same content', backup)
    expect(result.action).toBe('discard')
  })

  it('ファイル読み込み成功 + backup内容が異なる（未保存変更） → restore-content', () => {
    const backup = {
      content: 'unsaved changes',
      timestamp: '2024-01-01T00:00:00.000Z',
      filePath: '/path/B.md',
    }
    const result = resolveBackupForPendingFile('/path/B.md', 'file content', backup)
    expect(result).toEqual({ action: 'restore-content', content: 'unsaved changes' })
  })

  it('ファイル読み込み失敗 + backup.filePath一致 → restore-with-path', () => {
    const backup = {
      content: 'backup content',
      timestamp: '2024-01-01T00:00:00.000Z',
      filePath: '/path/B.md',
    }
    const result = resolveBackupForPendingFile('/path/B.md', null, backup)
    expect(result).toEqual({
      action: 'restore-with-path',
      content: 'backup content',
      filePath: '/path/B.md',
    })
  })

  it('ファイル読み込み失敗 + backup.filePath不一致 → discard', () => {
    const backup = {
      content: 'old file content',
      timestamp: '2024-01-01T00:00:00.000Z',
      filePath: '/path/OLD.md',
    }
    const result = resolveBackupForPendingFile('/path/B.md', null, backup)
    expect(result.action).toBe('discard')
  })

  it('ファイル読み込み成功 + backup.filePathが異なる（レースコンディション） → discard', () => {
    const backup = {
      content: 'content of old file',
      timestamp: '2024-01-01T00:00:00.000Z',
      filePath: '/path/OLD.md',
    }
    const result = resolveBackupForPendingFile('/path/B.md', 'content of B', backup)
    expect(result.action).toBe('discard')
  })

  it('backup.filePathがnullの場合 → discard', () => {
    const backup = {
      content: 'untitled content',
      timestamp: '2024-01-01T00:00:00.000Z',
      filePath: null,
    }
    const result = resolveBackupForPendingFile('/path/B.md', 'file content', backup)
    expect(result.action).toBe('discard')
  })

  it('ファイル読み込み失敗 + backup.filePathがnull → discard', () => {
    const backup = {
      content: 'untitled content',
      timestamp: '2024-01-01T00:00:00.000Z',
      filePath: null,
    }
    const result = resolveBackupForPendingFile('/path/B.md', null, backup)
    expect(result.action).toBe('discard')
  })
})
