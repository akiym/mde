import { renderHook, act, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

import type { FakePlatform } from '../platform/fake'

import { platform } from '../platform'
import { useWindowLifecycle, type WindowLifecycleOptions } from './useWindowLifecycle'

vi.mock('../platform', async () => {
  const { createFakePlatform } = await import('../platform/fake')
  return { platform: createFakePlatform() }
})

const fake = platform as FakePlatform

function createOptions(overrides: Partial<WindowLifecycleOptions> = {}): WindowLifecycleOptions {
  return {
    windowName: 'main',
    content: '',
    currentFilePath: null,
    setCurrentFilePath: vi.fn(),
    setRestoredContent: vi.fn(),
    openFileFromPath: vi.fn().mockResolvedValue(''),
    openDirectory: vi.fn(),
    saveFile: vi.fn().mockResolvedValue(undefined),
    isEdited: false,
    getEditorContent: () => '',
    getBackup: () => null,
    clearBackup: vi.fn(),
    formatTimestamp: (t) => t,
    isClosingRef: { current: false },
    ...overrides,
  }
}

// initialProps から推論されると rerender で string と null を行き来できないので、型を明示する
interface RerenderProps {
  currentFilePath: string | null
}

beforeEach(() => {
  localStorage.clear()
  fake.openedWindows.length = 0
  fake.focusedWindows.length = 0
  fake.openedFilesQueue.length = 0
  fake.openedDirectoriesQueue.length = 0
  fake.closeCalls = 0
  fake.config.existingWindows = []
  fake.config.chooseAnswer = undefined
})

describe('useWindowLifecycle', () => {
  it('openNewWindowは新しいウィンドウ名でopenを呼び、pending-fileを置く', async () => {
    const { result } = renderHook(() => useWindowLifecycle(createOptions()))

    await act(async () => {
      await result.current.openNewWindow('/notes/a.md')
    })

    expect(fake.openedWindows).toHaveLength(1)
    const label = fake.openedWindows[0]
    expect(label).toMatch(/^window-\d+$/)
    expect(localStorage.getItem(`pending-file-${label}`)).toBe('/notes/a.md')
    expect(localStorage.getItem(`new-window-${label}`)).toBe('true')
  })

  it('同じファイルを開いている別ウィンドウがあればフォーカスする', async () => {
    localStorage.setItem('window-1-file', '/notes/a.md')
    fake.config.existingWindows = ['window-1']
    const options = createOptions()
    const { result } = renderHook(() => useWindowLifecycle(options))

    await act(async () => {
      await result.current.openFileWithCheck('/notes/a.md')
    })

    expect(fake.focusedWindows).toEqual(['window-1'])
    expect(options.openFileFromPath).not.toHaveBeenCalled()
    expect(fake.openedWindows).toHaveLength(0)
  })

  it('空のUntitledウィンドウなら同じウィンドウでファイルを開く', async () => {
    const options = createOptions()
    const { result } = renderHook(() => useWindowLifecycle(options))

    await act(async () => {
      await result.current.openFileWithCheck('/notes/a.md')
    })

    expect(options.openFileFromPath).toHaveBeenCalledWith('/notes/a.md')
    expect(fake.openedWindows).toHaveLength(0)
  })

  it('未保存変更がありCancelを選ぶと閉じずisClosingRefを戻す', async () => {
    const isClosingRef = { current: false }
    fake.config.chooseAnswer = 'Cancel'
    const { result } = renderHook(() =>
      useWindowLifecycle(createOptions({ isEdited: true, isClosingRef })),
    )

    await act(async () => {
      await result.current.requestClose()
    })

    expect(fake.closeCalls).toBe(0)
    expect(isClosingRef.current).toBe(false)
  })

  it('未保存変更がありSaveを選ぶと保存してから閉じる', async () => {
    fake.config.chooseAnswer = 'Save'
    const options = createOptions({ isEdited: true, getEditorContent: () => 'body' })
    const { result } = renderHook(() => useWindowLifecycle(options))

    await act(async () => {
      await result.current.requestClose()
    })

    expect(options.saveFile).toHaveBeenCalledWith('body')
    expect(fake.closeCalls).toBe(1)
  })

  it('起動時に閉じているウィンドウの保存状態を新しいウィンドウとして復元する', async () => {
    localStorage.setItem('last-file-window-1', '/notes/a.md')
    renderHook(() => useWindowLifecycle(createOptions()))

    await waitFor(() => expect(fake.openedWindows).toHaveLength(1))
    const label = fake.openedWindows[0]
    expect(localStorage.getItem(`pending-file-${label}`)).toBe('/notes/a.md')
    expect(localStorage.getItem('last-file-window-1')).toBeNull()
  })

  it('ページのリロード時は開いたままのウィンドウを複製せず、その保存状態も消さない', async () => {
    localStorage.setItem('last-file-window-1', '/notes/a.md')
    localStorage.setItem('backup_content_window-2', 'draft')
    localStorage.setItem('backup_timestamp_window-2', '2026-01-01T00:00:00Z')
    fake.config.existingWindows = ['window-1', 'window-2']
    const options = createOptions()
    renderHook(() => useWindowLifecycle(options))

    // startup 処理が終わるまで待つ（復元があればここで open が呼ばれる）
    await act(async () => {
      await new Promise((r) => setTimeout(r, 0))
    })

    expect(fake.openedWindows).toHaveLength(0)
    expect(localStorage.getItem('last-file-window-1')).toBe('/notes/a.md')
    expect(localStorage.getItem('backup_content_window-2')).toBe('draft')
  })

  it('開いているファイルを、次の起動で開き直すキーと別のウィンドウから探すキーに書く', () => {
    const { rerender } = renderHook<unknown, RerenderProps>(
      (props) => useWindowLifecycle(createOptions(props)),
      { initialProps: { currentFilePath: '/notes/a.md' } },
    )
    expect(localStorage.getItem('last-file-main')).toBe('/notes/a.md')
    expect(localStorage.getItem('main-file')).toBe('/notes/a.md')

    rerender({ currentFilePath: null })

    expect(localStorage.getItem('last-file-main')).toBeNull()
    expect(localStorage.getItem('main-file')).toBeNull()
  })

  it('起動時は、開いているファイルのキーを書き換える前に last-file のファイルを開く', async () => {
    localStorage.setItem('last-file-main', '/notes/a.md')
    const options = createOptions()
    renderHook(() => useWindowLifecycle(options))

    await waitFor(() => expect(options.openFileFromPath).toHaveBeenCalledWith('/notes/a.md'))
  })

  it('閉じている途中は開いているファイルが変わってもキーを書かない', () => {
    const isClosingRef = { current: false }
    const { rerender } = renderHook<unknown, RerenderProps>(
      (props) => useWindowLifecycle(createOptions({ ...props, isClosingRef })),
      { initialProps: { currentFilePath: null } },
    )

    isClosingRef.current = true
    rerender({ currentFilePath: '/notes/new.md' })

    expect(localStorage.getItem('last-file-main')).toBeNull()
    expect(localStorage.getItem('main-file')).toBeNull()
  })

  describe('OS から開くよう頼まれたファイル', () => {
    /** openFileFromPath が currentFilePath を書き換える、アプリと同じつなぎ方 */
    function renderWithFileState() {
      return renderHook(() => {
        const [currentFilePath, setCurrentFilePath] = useState<string | null>(null)
        return {
          currentFilePath,
          lifecycle: useWindowLifecycle(
            createOptions({
              currentFilePath,
              setCurrentFilePath,
              openFileFromPath: async (path) => {
                setCurrentFilePath(path)
                return ''
              },
            }),
          ),
        }
      })
    }

    const pendingFiles = () =>
      fake.openedWindows.map((label) => localStorage.getItem(`pending-file-${label}`))

    it('アプリを起動した依頼は、合図が無くても起動処理の後に受け取って開く', async () => {
      fake.openedFilesQueue.push('/notes/a.md')
      const options = createOptions()

      renderHook(() => useWindowLifecycle(options))

      await waitFor(() => expect(options.openFileFromPath).toHaveBeenCalledWith('/notes/a.md'))
      expect(fake.openedWindows).toHaveLength(0)
      expect(fake.openedFilesQueue).toHaveLength(0)
    })

    it('起動時に復元したファイルは残し、頼まれたファイルは新しいウィンドウに開く', async () => {
      localStorage.setItem('last-file-main', '/notes/last.md')
      fake.openedFilesQueue.push('/notes/a.md')

      const { result } = renderWithFileState()

      await waitFor(() => expect(pendingFiles()).toEqual(['/notes/a.md']))
      expect(result.current.currentFilePath).toBe('/notes/last.md')
    })

    it('アプリを起動した依頼がディレクトリなら、起動処理の後にサイドバーへ渡す', async () => {
      fake.openedDirectoriesQueue.push('/notes')
      const options = createOptions()

      renderHook(() => useWindowLifecycle(options))

      await waitFor(() => expect(options.openDirectory).toHaveBeenCalledWith('/notes'))
      expect(options.openFileFromPath).not.toHaveBeenCalled()
      expect(fake.openedWindows).toHaveLength(0)
      expect(fake.openedDirectoriesQueue).toHaveLength(0)
    })

    it('起動後に届いたディレクトリは、最後の 1 つだけをサイドバーへ渡す', async () => {
      const options = createOptions()
      renderHook(() => useWindowLifecycle(options))
      await waitFor(() => expect(fake.openedFilesQueue).toHaveLength(0))

      await act(async () => {
        fake.emitOpenDirectories(['/notes', '/work'])
      })

      await waitFor(() => expect(options.openDirectory).toHaveBeenCalledWith('/work'))
      expect(options.openDirectory).toHaveBeenCalledTimes(1)
    })

    it('ファイルとディレクトリが一緒に届いたら、両方を開く', async () => {
      fake.openedFilesQueue.push('/notes/a.md')
      fake.openedDirectoriesQueue.push('/notes')
      const options = createOptions()

      renderHook(() => useWindowLifecycle(options))

      await waitFor(() => expect(options.openFileFromPath).toHaveBeenCalledWith('/notes/a.md'))
      expect(options.openDirectory).toHaveBeenCalledWith('/notes')
    })

    it('起動後は合図で受け取る', async () => {
      const options = createOptions()
      renderHook(() => useWindowLifecycle(options))
      await waitFor(() => expect(fake.openedFilesQueue).toHaveLength(0))

      await act(async () => {
        fake.emitOpenFiles(['/notes/a.md'])
      })

      await waitFor(() => expect(options.openFileFromPath).toHaveBeenCalledWith('/notes/a.md'))
    })

    it('複数なら 1 つ目だけをこのウィンドウに、残りは別々の新しいウィンドウに開き、重複はまとめる', async () => {
      const { result } = renderWithFileState()
      await act(async () => {})

      await act(async () => {
        fake.emitOpenFiles(['/notes/a.md', '/notes/b.md', '/notes/a.md', '/notes/c.md'])
      })

      await waitFor(() => expect(pendingFiles()).toEqual(['/notes/b.md', '/notes/c.md']))
      expect(result.current.currentFilePath).toBe('/notes/a.md')
      expect(new Set(fake.openedWindows).size).toBe(2)
    })

    it('1 つずつ続けて届いても、後のファイルが先のファイルを上書きしない', async () => {
      const { result } = renderWithFileState()
      await act(async () => {})

      await act(async () => {
        fake.emitOpenFiles(['/notes/a.md'])
        fake.emitOpenFiles(['/notes/b.md'])
      })

      await waitFor(() => expect(pendingFiles()).toEqual(['/notes/b.md']))
      expect(result.current.currentFilePath).toBe('/notes/a.md')
    })
  })
})
