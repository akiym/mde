import { renderHook, act } from '@testing-library/react'
import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
  type Mock,
  type MockInstance,
} from 'vitest'

import { platform } from '../platform'
import { checkHasUnsavedChanges, useFileOperations } from './useFileOperations'

vi.mock('../platform', async () => {
  const { createFakePlatform } = await import('../platform/fake')
  return { platform: createFakePlatform() }
})

let mockSave: MockInstance<typeof platform.dialog.saveFile>
let mockReadTextFile: MockInstance<typeof platform.fs.readTextFile>
let mockWriteTextFile: MockInstance<typeof platform.fs.writeTextFile>

describe('checkHasUnsavedChanges', () => {
  it('コンテンツが変更されている場合はtrueを返す', () => {
    expect(checkHasUnsavedChanges('new content', 'old content')).toBe(true)
  })

  it('コンテンツが同じ場合はfalseを返す', () => {
    expect(checkHasUnsavedChanges('same content', 'same content')).toBe(false)
  })

  it('コンテンツが空の場合はfalseを返す', () => {
    expect(checkHasUnsavedChanges('', 'saved content')).toBe(false)
  })

  it('コンテンツが空白のみの場合はfalseを返す', () => {
    expect(checkHasUnsavedChanges('   ', 'saved content')).toBe(false)
    expect(checkHasUnsavedChanges('\t\n', 'saved content')).toBe(false)
  })

  it('両方空の場合はfalseを返す', () => {
    expect(checkHasUnsavedChanges('', '')).toBe(false)
  })

  it('savedContentが空でcontentが存在する場合はtrueを返す', () => {
    expect(checkHasUnsavedChanges('new content', '')).toBe(true)
  })

  it('トリム後に同じでも元が異なればtrueを返す', () => {
    expect(checkHasUnsavedChanges('content', ' content ')).toBe(true)
  })
})

describe('useFileOperations', () => {
  let clearBackup: Mock<() => void>

  beforeEach(() => {
    // resetAllMocks, not clearAllMocks: implementations set by one test would
    // otherwise leak into the next one.
    vi.resetAllMocks()
    // afterEach restores the spies, so they are re-created for every test.
    mockSave = vi.spyOn(platform.dialog, 'saveFile')
    mockReadTextFile = vi.spyOn(platform.fs, 'readTextFile')
    mockWriteTextFile = vi.spyOn(platform.fs, 'writeTextFile')
    mockWriteTextFile.mockResolvedValue(undefined)
    clearBackup = vi.fn<() => void>()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    vi.restoreAllMocks()
  })

  describe('openFileFromPath', () => {
    it('ファイルの内容を返して状態を更新する', async () => {
      mockReadTextFile.mockResolvedValue('file body')
      const { result } = renderHook(() => useFileOperations(clearBackup))

      let returned: string | null = null
      await act(async () => {
        returned = await result.current.openFileFromPath('/notes/a.md')
      })

      expect(returned).toBe('file body')
      expect(result.current.content).toBe('file body')
      expect(result.current.currentFilePath).toBe('/notes/a.md')
      expect(result.current.isEdited).toBe(false)
    })

    it('読み込みに失敗した場合はnullを返して状態を変えない', async () => {
      mockReadTextFile.mockRejectedValue(new Error('missing'))
      const { result } = renderHook(() => useFileOperations(clearBackup))

      let returned: string | null = 'unset'
      await act(async () => {
        returned = await result.current.openFileFromPath('/notes/a.md')
      })

      expect(returned).toBeNull()
      expect(result.current.currentFilePath).toBeNull()
      expect(result.current.content).toBe('')
    })
  })

  describe('saveFile', () => {
    it('パスが決まっている場合はそのパスに書き込む', async () => {
      mockReadTextFile.mockResolvedValue('file body')
      const { result } = renderHook(() => useFileOperations(clearBackup))
      await act(async () => {
        await result.current.openFileFromPath('/notes/a.md')
      })

      await act(async () => {
        await result.current.saveFile('edited')
      })

      expect(mockWriteTextFile).toHaveBeenCalledWith('/notes/a.md', 'edited')
      expect(clearBackup).toHaveBeenCalled()
      expect(mockSave).not.toHaveBeenCalled()
    })

    it('パスが未設定の場合は保存ダイアログにフォールバックする', async () => {
      mockSave.mockResolvedValue('/notes/new.md')
      const { result } = renderHook(() => useFileOperations(clearBackup))

      await act(async () => {
        await result.current.saveFile('body')
      })

      expect(mockSave).toHaveBeenCalled()
      expect(mockWriteTextFile).toHaveBeenCalledWith('/notes/new.md', 'body')
      expect(result.current.currentFilePath).toBe('/notes/new.md')
    })

    it('書き込みに失敗した場合は未保存のままにする', async () => {
      mockReadTextFile.mockResolvedValue('file body')
      mockWriteTextFile.mockRejectedValue(new Error('disk full'))
      const { result } = renderHook(() => useFileOperations(clearBackup))
      await act(async () => {
        await result.current.openFileFromPath('/notes/a.md')
      })
      act(() => {
        result.current.setContent('edited')
      })

      await act(async () => {
        await result.current.saveFile('edited')
      })

      expect(result.current.isEdited).toBe(true)
      expect(clearBackup).not.toHaveBeenCalled()
    })
  })

  describe('saveFileAs', () => {
    it('選択したパスに書き込んで状態を更新する', async () => {
      mockSave.mockResolvedValue('/notes/new.md')
      const { result } = renderHook(() => useFileOperations(clearBackup))

      await act(async () => {
        await result.current.saveFileAs('body')
      })

      expect(mockWriteTextFile).toHaveBeenCalledWith('/notes/new.md', 'body')
      expect(result.current.currentFilePath).toBe('/notes/new.md')
      expect(clearBackup).toHaveBeenCalled()
    })

    it('ダイアログがキャンセルされた場合は何もしない', async () => {
      mockSave.mockResolvedValue(null)
      const { result } = renderHook(() => useFileOperations(clearBackup))

      await act(async () => {
        await result.current.saveFileAs('body')
      })

      expect(mockWriteTextFile).not.toHaveBeenCalled()
      expect(result.current.currentFilePath).toBeNull()
      expect(clearBackup).not.toHaveBeenCalled()
    })
  })

  describe('isEdited', () => {
    it('保存後は未保存の変更がない状態になる', async () => {
      mockSave.mockResolvedValue('/notes/new.md')
      const { result } = renderHook(() => useFileOperations(clearBackup))
      act(() => {
        result.current.setContent('body')
      })
      expect(result.current.isEdited).toBe(true)

      await act(async () => {
        await result.current.saveFileAs('body')
      })

      expect(result.current.isEdited).toBe(false)
    })
  })
})
