import { renderHook, act, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach, type MockInstance } from 'vitest'

import { platform } from '../platform'
import { useSidebar } from './useSidebar'

vi.mock('../platform', async () => {
  const { createFakePlatform } = await import('../platform/fake')
  return { platform: createFakePlatform() }
})

let mockOpenDirectory: MockInstance<typeof platform.dialog.openDirectory>
let mockReadDir: MockInstance<typeof platform.fs.readDir>
let mockReadTextFile: MockInstance<typeof platform.fs.readTextFile>
let mockStat: MockInstance<typeof platform.fs.stat>
let mockWriteTextFile: MockInstance<typeof platform.fs.writeTextFile>

const WINDOW = 'main'
const key = (name: string) => `mde-sidebar-${name}_${WINDOW}`

/** Minimal in-memory tree the mocked fs plugin serves. */
const dirs = new Map<string, { name: string; isDirectory: boolean }[]>()
const contents = new Map<string, string>()
const mtimes = new Map<string, number>()

function addDir(path: string, entries: { name: string; isDirectory: boolean }[]) {
  dirs.set(path, entries)
}

function addFile(path: string, content: string, modifiedAt = 0) {
  contents.set(path, content)
  mtimes.set(path, modifiedAt)
}

beforeEach(() => {
  vi.resetAllMocks()
  localStorage.clear()
  dirs.clear()
  contents.clear()
  mtimes.clear()

  // afterEach restores the spies, so they are re-created for every test.
  mockOpenDirectory = vi.spyOn(platform.dialog, 'openDirectory')
  mockReadDir = vi.spyOn(platform.fs, 'readDir')
  mockReadTextFile = vi.spyOn(platform.fs, 'readTextFile')
  mockStat = vi.spyOn(platform.fs, 'stat')
  mockWriteTextFile = vi.spyOn(platform.fs, 'writeTextFile')
  mockReadDir.mockImplementation(async (path) => {
    const entries = dirs.get(path)
    if (!entries) throw new Error(`no such directory: ${path}`)
    return entries
  })
  mockReadTextFile.mockImplementation(async (path) => {
    const content = contents.get(path)
    if (content === undefined) throw new Error(`no such file: ${path}`)
    return content
  })
  mockStat.mockImplementation(async (path) => ({ mtime: mtimes.get(path) ?? 0 }))
  mockWriteTextFile.mockResolvedValue(undefined)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('localStorageの永続化', () => {
  it('ウィンドウごとに別のキーを使う', () => {
    localStorage.setItem('mde-sidebar-open_other', 'true')

    const { result } = renderHook(() => useSidebar(WINDOW))

    expect(result.current.isOpen).toBe(false)
  })

  it('開閉状態を保存する', () => {
    const { result } = renderHook(() => useSidebar(WINDOW))

    act(() => {
      result.current.toggleSidebar()
    })

    expect(result.current.isOpen).toBe(true)
    expect(localStorage.getItem(key('open'))).toBe('true')
  })

  it('保存された開閉状態を復元する', () => {
    localStorage.setItem(key('open'), 'true')

    const { result } = renderHook(() => useSidebar(WINDOW))

    expect(result.current.isOpen).toBe(true)
  })

  it('選択中のディレクトリを保存する', async () => {
    addDir('/notes', [])
    const { result } = renderHook(() => useSidebar(WINDOW))

    act(() => {
      result.current.selectDirectory('/notes')
    })

    expect(localStorage.getItem(key('selected-dir'))).toBe('/notes')
    await waitFor(() => expect(result.current.selectedDir).toBe('/notes'))
  })
})

describe('ディレクトリツリーの読み込み', () => {
  beforeEach(() => {
    addDir('/notes', [
      { name: 'b', isDirectory: true },
      { name: 'a', isDirectory: true },
      { name: '.hidden', isDirectory: true },
      { name: 'note.md', isDirectory: false },
      { name: 'image.png', isDirectory: false },
    ])
    addDir('/notes/a', [{ name: 'deep.md', isDirectory: false }])
    addDir('/notes/b', [])
    addFile('/notes/note.md', '# Title')
    addFile('/notes/a/deep.md', '# Deep')
  })

  it('保存されたルートディレクトリを読み込む', async () => {
    localStorage.setItem(key('root-dir'), '/notes')

    const { result } = renderHook(() => useSidebar(WINDOW))

    await waitFor(() => expect(result.current.rootEntry).not.toBeNull())
    expect(result.current.rootEntry!.path).toBe('/notes')
    expect(result.current.rootEntry!.name).toBe('notes')
  })

  it('隠しディレクトリを除外して名前順に並べる', async () => {
    localStorage.setItem(key('root-dir'), '/notes')

    const { result } = renderHook(() => useSidebar(WINDOW))

    await waitFor(() => expect(result.current.rootEntry).not.toBeNull())
    expect(result.current.rootEntry!.children.map((c) => c.name)).toEqual(['a', 'b'])
  })

  it('Markdownファイルだけを数える', async () => {
    localStorage.setItem(key('root-dir'), '/notes')

    const { result } = renderHook(() => useSidebar(WINDOW))

    await waitFor(() => expect(result.current.rootEntry).not.toBeNull())
    expect(result.current.rootEntry!.fileCount).toBe(1)
  })

  it('ルートディレクトリを選択中のディレクトリの既定にする', async () => {
    localStorage.setItem(key('root-dir'), '/notes')

    const { result } = renderHook(() => useSidebar(WINDOW))

    await waitFor(() => expect(result.current.selectedDir).toBe('/notes'))
  })

  it('保存された選択中ディレクトリを上書きしない', async () => {
    localStorage.setItem(key('root-dir'), '/notes')
    localStorage.setItem(key('selected-dir'), '/notes/a')

    const { result } = renderHook(() => useSidebar(WINDOW))

    await waitFor(() => expect(result.current.rootEntry).not.toBeNull())
    expect(result.current.selectedDir).toBe('/notes/a')
  })

  it('展開済みディレクトリを復元して子を読み込む', async () => {
    localStorage.setItem(key('root-dir'), '/notes')
    localStorage.setItem(key('expanded-dirs'), JSON.stringify(['/notes/b']))
    addDir('/notes/b', [{ name: 'child', isDirectory: true }])
    addDir('/notes/b/child', [])

    const { result } = renderHook(() => useSidebar(WINDOW))

    await waitFor(() => expect(result.current.rootEntry).not.toBeNull())
    const b = result.current.rootEntry!.children.find((c) => c.name === 'b')!
    expect(b.isExpanded).toBe(true)
    expect(b.children.map((c) => c.name)).toEqual(['child'])
  })
})

describe('ファイル一覧', () => {
  beforeEach(() => {
    addDir('/notes', [
      { name: 'old.md', isDirectory: false },
      { name: 'new.markdown', isDirectory: false },
      { name: 'image.png', isDirectory: false },
      { name: '.hidden.md', isDirectory: false },
      { name: 'sub', isDirectory: true },
    ])
    addDir('/notes/sub', [])
    addFile('/notes/old.md', '# Old title\nbody of old', 1000)
    addFile('/notes/new.markdown', '# New title\n**body** of new', 2000)
  })

  it('Markdownファイルだけを更新日時の新しい順に並べる', async () => {
    localStorage.setItem(key('root-dir'), '/notes')

    const { result } = renderHook(() => useSidebar(WINDOW))

    await waitFor(() => expect(result.current.files).toHaveLength(2))
    expect(result.current.files.map((f) => f.name)).toEqual(['new.markdown', 'old.md'])
  })

  it('先頭行の見出しをタイトルに使う', async () => {
    localStorage.setItem(key('root-dir'), '/notes')

    const { result } = renderHook(() => useSidebar(WINDOW))

    await waitFor(() => expect(result.current.files).toHaveLength(2))
    expect(result.current.files[0].title).toBe('New title')
  })

  it('2行目以降をMarkdown記号を除いたプレビューにする', async () => {
    localStorage.setItem(key('root-dir'), '/notes')

    const { result } = renderHook(() => useSidebar(WINDOW))

    await waitFor(() => expect(result.current.files).toHaveLength(2))
    expect(result.current.files[0].preview).toBe('body of new')
  })

  it('読み込めないファイルはファイル名をタイトルにする', async () => {
    contents.delete('/notes/old.md')
    localStorage.setItem(key('root-dir'), '/notes')

    const { result } = renderHook(() => useSidebar(WINDOW))

    await waitFor(() => expect(result.current.files).toHaveLength(2))
    const old = result.current.files.find((f) => f.name === 'old.md')!
    expect(old.title).toBe('old.md')
    expect(old.preview).toBe('')
  })
})

describe('toggleDirectoryExpanded', () => {
  beforeEach(() => {
    addDir('/notes', [{ name: 'a', isDirectory: true }])
    addDir('/notes/a', [{ name: 'child', isDirectory: true }])
    addDir('/notes/a/child', [])
    localStorage.setItem(key('root-dir'), '/notes')
  })

  it('サブディレクトリを持つディレクトリは初期表示で展開される', async () => {
    const { result } = renderHook(() => useSidebar(WINDOW))
    await waitFor(() => expect(result.current.rootEntry).not.toBeNull())

    const a = result.current.rootEntry!.children[0]
    expect(a.isExpanded).toBe(true)
    expect(a.children.map((c) => c.name)).toEqual(['child'])
    expect(JSON.parse(localStorage.getItem(key('expanded-dirs'))!)).toContain('/notes/a')
  })

  it('折りたたむと子を捨てて保存から外す', async () => {
    const { result } = renderHook(() => useSidebar(WINDOW))
    await waitFor(() => expect(result.current.rootEntry).not.toBeNull())

    await act(async () => {
      await result.current.toggleDirectoryExpanded('/notes/a')
    })

    const a = result.current.rootEntry!.children[0]
    expect(a.isExpanded).toBe(false)
    expect(a.children).toEqual([])
    expect(JSON.parse(localStorage.getItem(key('expanded-dirs'))!)).not.toContain('/notes/a')
  })

  it('再展開すると子を読み込み直して保存する', async () => {
    const { result } = renderHook(() => useSidebar(WINDOW))
    await waitFor(() => expect(result.current.rootEntry).not.toBeNull())
    await act(async () => {
      await result.current.toggleDirectoryExpanded('/notes/a')
    })

    await act(async () => {
      await result.current.toggleDirectoryExpanded('/notes/a')
    })

    const a = result.current.rootEntry!.children[0]
    expect(a.isExpanded).toBe(true)
    expect(a.children.map((c) => c.name)).toEqual(['child'])
    expect(JSON.parse(localStorage.getItem(key('expanded-dirs'))!)).toContain('/notes/a')
  })
})

describe('openFolder', () => {
  beforeEach(() => {
    addDir('/picked', [])
  })

  it('選択されたフォルダをルートにしてサイドバーを開く', async () => {
    mockOpenDirectory.mockResolvedValue('/picked')
    const { result } = renderHook(() => useSidebar(WINDOW))

    await act(async () => {
      await result.current.openFolder()
    })

    expect(result.current.rootDir).toBe('/picked')
    expect(result.current.selectedDir).toBe('/picked')
    expect(result.current.isOpen).toBe(true)
    expect(localStorage.getItem(key('root-dir'))).toBe('/picked')
  })

  it('以前の展開状態を捨てる', async () => {
    localStorage.setItem(key('expanded-dirs'), JSON.stringify(['/old/a']))
    mockOpenDirectory.mockResolvedValue('/picked')
    const { result } = renderHook(() => useSidebar(WINDOW))

    await act(async () => {
      await result.current.openFolder()
    })

    expect(localStorage.getItem(key('expanded-dirs'))).toBe('[]')
  })

  it('キャンセルされた場合は何も変えない', async () => {
    mockOpenDirectory.mockResolvedValue(null)
    const { result } = renderHook(() => useSidebar(WINDOW))

    await act(async () => {
      await result.current.openFolder()
    })

    expect(result.current.rootDir).toBeNull()
    expect(result.current.isOpen).toBe(false)
    expect(localStorage.getItem(key('root-dir'))).toBeNull()
  })
})

describe('openFolderAt', () => {
  beforeEach(() => {
    addDir('/given', [])
  })

  it('渡されたフォルダを、ダイアログを出さずにルートにしてサイドバーを開く', async () => {
    localStorage.setItem(key('expanded-dirs'), JSON.stringify(['/old/a']))
    const { result } = renderHook(() => useSidebar(WINDOW))

    await act(async () => {
      result.current.openFolderAt('/given')
    })

    expect(mockOpenDirectory).not.toHaveBeenCalled()
    expect(result.current.rootDir).toBe('/given')
    expect(result.current.selectedDir).toBe('/given')
    expect(result.current.isOpen).toBe(true)
    expect(localStorage.getItem(key('root-dir'))).toBe('/given')
    expect(localStorage.getItem(key('selected-dir'))).toBe('/given')
    expect(localStorage.getItem(key('open'))).toBe('true')
    expect(localStorage.getItem(key('expanded-dirs'))).toBe('[]')
  })
})

describe('createNewFile', () => {
  it('選択中のディレクトリがない場合はnullを返す', async () => {
    const { result } = renderHook(() => useSidebar(WINDOW))

    let created: string | null = 'unset'
    await act(async () => {
      created = await result.current.createNewFile()
    })

    expect(created).toBeNull()
    expect(mockWriteTextFile).not.toHaveBeenCalled()
  })

  it('選択中のディレクトリに空ファイルを作って一覧を更新する', async () => {
    addDir('/notes', [])
    localStorage.setItem(key('root-dir'), '/notes')
    const { result } = renderHook(() => useSidebar(WINDOW))
    await waitFor(() => expect(result.current.selectedDir).toBe('/notes'))

    let created: string | null = null
    await act(async () => {
      created = await result.current.createNewFile()
    })

    expect(created).toMatch(/^\/notes\/\d{14}\.md$/)
    expect(mockWriteTextFile).toHaveBeenCalledWith(created, '')
  })
})
