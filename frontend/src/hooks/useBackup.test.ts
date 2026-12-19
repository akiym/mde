import { renderHook, act } from '@testing-library/react'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'

import { formatTimestamp, useBackup } from './useBackup'

describe('formatTimestamp', () => {
  it('ISO形式の日付文字列を変換できる', () => {
    const isoString = '2024-01-15T10:30:00.000Z'
    const result = formatTimestamp(isoString)
    expect(typeof result).toBe('string')
    expect(result.length).toBeGreaterThan(0)
  })

  it('有効な日時文字列を返す', () => {
    const isoString = '2024-06-20T15:45:30.000Z'
    const result = formatTimestamp(isoString)
    expect(result).toMatch(/\d/)
  })

  it('無効な日付でもInvalid Dateを返す', () => {
    const result = formatTimestamp('invalid')
    expect(result).toBe('Invalid Date')
  })
})

describe('useBackup', () => {
  const windowLabel = 'test-window'
  const BACKUP_CONTENT_KEY = `backup_content_${windowLabel}`
  const BACKUP_TIMESTAMP_KEY = `backup_timestamp_${windowLabel}`
  const BACKUP_FILEPATH_KEY = `backup_filepath_${windowLabel}`

  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    localStorage.clear()
  })

  describe('saveBackup', () => {
    it('コンテンツとタイムスタンプをlocalStorageに保存できる', () => {
      const { result } = renderHook(() => useBackup(windowLabel))

      act(() => {
        result.current.saveBackup('test content', null)
      })

      expect(localStorage.getItem(BACKUP_CONTENT_KEY)).toBe('test content')
      expect(localStorage.getItem(BACKUP_TIMESTAMP_KEY)).toBeTruthy()
      expect(localStorage.getItem(BACKUP_FILEPATH_KEY)).toBeNull()
    })

    it('ファイルパスも保存できる', () => {
      const { result } = renderHook(() => useBackup(windowLabel))

      act(() => {
        result.current.saveBackup('test content', '/path/to/file.md')
      })

      expect(localStorage.getItem(BACKUP_FILEPATH_KEY)).toBe('/path/to/file.md')
    })

    it('ファイルパスがnullの場合は既存のパスを削除する', () => {
      localStorage.setItem(BACKUP_FILEPATH_KEY, '/old/path.md')
      const { result } = renderHook(() => useBackup(windowLabel))

      act(() => {
        result.current.saveBackup('test content', null)
      })

      expect(localStorage.getItem(BACKUP_FILEPATH_KEY)).toBeNull()
    })
  })

  describe('getBackup', () => {
    it('保存されたバックアップを取得できる', () => {
      localStorage.setItem(BACKUP_CONTENT_KEY, 'saved content')
      localStorage.setItem(BACKUP_TIMESTAMP_KEY, '2024-01-15T10:00:00.000Z')
      localStorage.setItem(BACKUP_FILEPATH_KEY, '/path/to/file.md')

      const { result } = renderHook(() => useBackup(windowLabel))
      const backup = result.current.getBackup()

      expect(backup).toEqual({
        content: 'saved content',
        timestamp: '2024-01-15T10:00:00.000Z',
        filePath: '/path/to/file.md',
      })
    })

    it('ファイルパスがない場合はnullを返す', () => {
      localStorage.setItem(BACKUP_CONTENT_KEY, 'saved content')
      localStorage.setItem(BACKUP_TIMESTAMP_KEY, '2024-01-15T10:00:00.000Z')

      const { result } = renderHook(() => useBackup(windowLabel))
      const backup = result.current.getBackup()

      expect(backup?.filePath).toBeNull()
    })

    it('バックアップが存在しない場合はnullを返す', () => {
      const { result } = renderHook(() => useBackup(windowLabel))
      const backup = result.current.getBackup()

      expect(backup).toBeNull()
    })

    it('コンテンツのみでタイムスタンプがない場合はnullを返す', () => {
      localStorage.setItem(BACKUP_CONTENT_KEY, 'saved content')

      const { result } = renderHook(() => useBackup(windowLabel))
      const backup = result.current.getBackup()

      expect(backup).toBeNull()
    })
  })

  describe('clearBackup', () => {
    it('全てのバックアップデータを削除できる', () => {
      localStorage.setItem(BACKUP_CONTENT_KEY, 'saved content')
      localStorage.setItem(BACKUP_TIMESTAMP_KEY, '2024-01-15T10:00:00.000Z')
      localStorage.setItem(BACKUP_FILEPATH_KEY, '/path/to/file.md')

      const { result } = renderHook(() => useBackup(windowLabel))

      act(() => {
        result.current.clearBackup()
      })

      expect(localStorage.getItem(BACKUP_CONTENT_KEY)).toBeNull()
      expect(localStorage.getItem(BACKUP_TIMESTAMP_KEY)).toBeNull()
      expect(localStorage.getItem(BACKUP_FILEPATH_KEY)).toBeNull()
    })
  })
})
