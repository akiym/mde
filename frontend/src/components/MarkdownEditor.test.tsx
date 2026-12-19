import { foldAtCursor, getFoldState, type FoldState } from '@akiym/mde-editor'
import { EditorView } from '@codemirror/view'
import { render, screen, fireEvent, act } from '@testing-library/react'
import { createRef, type RefObject } from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

import type { FakePlatform } from '../platform/fake'

import { loadFolds, saveFolds } from '../lib/foldStorage'
import { platform } from '../platform'
import { MarkdownEditor } from './MarkdownEditor'

vi.mock('../platform', async () => {
  const { createFakePlatform } = await import('../platform/fake')
  return { platform: createFakePlatform() }
})

const fake = platform as FakePlatform

const fontSettings = { fontFamily: '"Menlo"', fontSize: 14, lineHeight: 1.3 }

function renderEditor(overrides: Partial<Parameters<typeof MarkdownEditor>[0]> = {}) {
  const editorViewRef = createRef<EditorView | null>() as RefObject<EditorView | null>
  const props = {
    fontSettings,
    initialContent: null,
    isDark: false,
    content: '',
    savedContent: '',
    setContent: vi.fn(),
    currentFilePath: null,
    openFile: vi.fn(),
    saveFile: vi.fn(),
    saveFileAs: vi.fn(),
    saveBackup: vi.fn(),
    editorViewRef,
    ...overrides,
  }

  const view = render(<MarkdownEditor {...props} />)
  return { ...view, props, editorViewRef }
}

beforeEach(() => {
  localStorage.clear()
})

afterEach(() => {
  vi.useRealTimers()
  localStorage.clear()
})

describe('ステータスバー', () => {
  it('行数とバイト数を表示する', () => {
    renderEditor({ content: 'one\ntwo\nthree' })

    expect(screen.getByText('3 lines, 13 B')).toBeInTheDocument()
  })

  it('マルチバイト文字をUTF-8のバイト数で数える', () => {
    renderEditor({ content: 'あい' })

    expect(screen.getByText('1 lines, 6 B')).toBeInTheDocument()
  })

  it('カーソル位置を行:桁で表示する', () => {
    const { editorViewRef } = renderEditor({ content: 'one\ntwo' })

    act(() => {
      editorViewRef.current!.dispatch({ selection: { anchor: 6 } })
    })

    expect(screen.getByText('2:3')).toBeInTheDocument()
  })

  it('チェックボックスを集計する', () => {
    renderEditor({ content: '- [ ] todo\n- [x] done\n- [ ] another' })

    expect(screen.getByText('1/3')).toBeInTheDocument()
  })

  it('チェックボックスがない場合は集計を表示しない', () => {
    renderEditor({ content: 'plain text' })

    expect(screen.queryByText('0/0')).not.toBeInTheDocument()
  })
})

describe('自動保存', () => {
  it('既定で有効になっている', () => {
    renderEditor()

    expect(screen.getByTitle('Auto Save: ON')).toBeInTheDocument()
  })

  it('localStorageの設定を復元する', () => {
    localStorage.setItem('autoSave', 'false')

    renderEditor()

    expect(screen.getByTitle('Auto Save: OFF')).toBeInTheDocument()
  })

  it('トグルをlocalStorageに保存する', () => {
    renderEditor()

    fireEvent.click(screen.getByTitle('Auto Save: ON'))

    expect(localStorage.getItem('autoSave')).toBe('false')
    expect(screen.getByTitle('Auto Save: OFF')).toBeInTheDocument()
  })

  it('ファイルを開いている場合は編集の1秒後に保存する', () => {
    vi.useFakeTimers()
    const saveFile = vi.fn()
    const { editorViewRef } = renderEditor({ currentFilePath: '/notes/a.md', saveFile })

    act(() => {
      editorViewRef.current!.dispatch({ changes: { from: 0, insert: 'edited' } })
    })
    expect(saveFile).not.toHaveBeenCalled()

    act(() => {
      vi.advanceTimersByTime(1000)
    })

    expect(saveFile).toHaveBeenCalledWith('edited')
  })

  it('編集が続く間は保存を先送りする', () => {
    vi.useFakeTimers()
    const saveFile = vi.fn()
    const { editorViewRef } = renderEditor({ currentFilePath: '/notes/a.md', saveFile })

    act(() => {
      editorViewRef.current!.dispatch({ changes: { from: 0, insert: 'a' } })
    })
    act(() => {
      vi.advanceTimersByTime(900)
      editorViewRef.current!.dispatch({ changes: { from: 1, insert: 'b' } })
    })
    act(() => {
      vi.advanceTimersByTime(900)
    })
    expect(saveFile).not.toHaveBeenCalled()

    act(() => {
      vi.advanceTimersByTime(100)
    })

    expect(saveFile).toHaveBeenCalledTimes(1)
  })

  it('ファイルを開いていない場合はバックアップを取る', () => {
    vi.useFakeTimers()
    const saveBackup = vi.fn()
    const saveFile = vi.fn()
    const { editorViewRef } = renderEditor({ currentFilePath: null, saveFile, saveBackup })

    act(() => {
      editorViewRef.current!.dispatch({ changes: { from: 0, insert: 'draft' } })
    })
    act(() => {
      vi.advanceTimersByTime(500)
    })

    expect(saveBackup).toHaveBeenCalledWith('draft', null)
    expect(saveFile).not.toHaveBeenCalled()
  })

  it('自動保存が無効ならファイルを開いていてもバックアップを取る', () => {
    vi.useFakeTimers()
    localStorage.setItem('autoSave', 'false')
    const saveBackup = vi.fn()
    const saveFile = vi.fn()
    const { editorViewRef } = renderEditor({
      currentFilePath: '/notes/a.md',
      saveFile,
      saveBackup,
    })

    act(() => {
      editorViewRef.current!.dispatch({ changes: { from: 0, insert: 'draft' } })
    })
    act(() => {
      vi.advanceTimersByTime(1000)
    })

    expect(saveFile).not.toHaveBeenCalled()
    expect(saveBackup).toHaveBeenCalledWith('draft', '/notes/a.md')
  })

  it('ディスクから読み直した本文は保存し直さず、保留中の保存も取り消す', () => {
    vi.useFakeTimers()
    const saveFile = vi.fn()
    const { editorViewRef, rerender, props } = renderEditor({
      content: 'one',
      savedContent: 'one',
      currentFilePath: '/a.md',
      saveFile,
    })
    act(() => {
      editorViewRef.current!.dispatch({ changes: { from: 3, insert: '!' } })
    })

    rerender(<MarkdownEditor {...props} content="two" savedContent="two" />)
    act(() => {
      vi.advanceTimersByTime(1000)
    })

    expect(editorViewRef.current!.state.doc.toString()).toBe('two')
    expect(saveFile).not.toHaveBeenCalled()
  })

  it('保存済みの内容と違う本文が外から届いたら保存する(プレゼンテーションモードでの編集)', () => {
    vi.useFakeTimers()
    const saveFile = vi.fn()
    const { rerender, props } = renderEditor({
      content: 'one',
      savedContent: 'one',
      currentFilePath: '/a.md',
      saveFile,
    })

    rerender(<MarkdownEditor {...props} content="two" />)
    act(() => {
      vi.advanceTimersByTime(1000)
    })

    expect(saveFile).toHaveBeenCalledWith('two')
  })

  it('トグルすると保留中の保存を取り消す', () => {
    vi.useFakeTimers()
    const saveFile = vi.fn()
    const { editorViewRef } = renderEditor({ currentFilePath: '/notes/a.md', saveFile })
    act(() => {
      editorViewRef.current!.dispatch({ changes: { from: 0, insert: 'edited' } })
    })

    fireEvent.click(screen.getByTitle('Auto Save: ON'))
    act(() => {
      vi.advanceTimersByTime(1000)
    })

    expect(saveFile).not.toHaveBeenCalled()
  })
})

describe('編集の通知', () => {
  it('編集内容をsetContentで親に伝える', () => {
    const setContent = vi.fn()
    const { editorViewRef } = renderEditor({ setContent })

    act(() => {
      editorViewRef.current!.dispatch({ changes: { from: 0, insert: 'typed' } })
    })

    expect(setContent).toHaveBeenCalledWith('typed')
  })

  it('editorViewRefに生成したビューを渡す', () => {
    const { editorViewRef } = renderEditor({ content: 'body' })

    expect(editorViewRef.current).toBeInstanceOf(EditorView)
    expect(editorViewRef.current!.state.doc.toString()).toBe('body')
  })
})

describe('メニューイベント', () => {
  it('menu-saveでエディタの内容をsaveFileに渡す', async () => {
    const saveFile = vi.fn()
    renderEditor({ saveFile, content: '# Hello' })

    await act(async () => {
      fake.emitMenu('menu-save')
    })

    expect(saveFile).toHaveBeenCalledWith('# Hello')
  })

  it('props を差し替えた後のメニューイベントは新しいハンドラを呼ぶ', async () => {
    const first = vi.fn().mockResolvedValue(undefined)
    const second = vi.fn().mockResolvedValue(undefined)
    const { rerender, props } = renderEditor({ saveFile: first })
    rerender(<MarkdownEditor {...props} saveFile={second} />)

    await act(async () => {
      fake.emitMenu('menu-save')
    })

    expect(first).not.toHaveBeenCalled()
    expect(second).toHaveBeenCalledTimes(1)
  })

  it('再レンダーしてもメニューを再購読しない', () => {
    const onMenu = vi.spyOn(fake.window, 'onMenu')
    try {
      const { rerender, props } = renderEditor({ saveFile: vi.fn() })
      const calls = onMenu.mock.calls.length
      rerender(<MarkdownEditor {...props} saveFile={vi.fn()} openFile={vi.fn()} />)

      expect(onMenu.mock.calls.length).toBe(calls)
    } finally {
      onMenu.mockRestore()
    }
  })
})

describe('開閉状態の保存', () => {
  const DOC = '# A\n- a1\n  - a2\n    - a3\n# B\n- b1\n  - b2'
  const DOC2 = '# X\n- x1\n  - x2'
  const A1: FoldState = [{ line: 2, text: '- a1' }]
  const B: FoldState = [{ line: 5, text: '# B' }]

  const fold = (view: EditorView, lineNumber: number) => {
    act(() => {
      view.dispatch({ selection: { anchor: view.state.doc.line(lineNumber).from } })
      foldAtCursor(view)
    })
  }
  const advance = (ms: number) => {
    act(() => {
      vi.advanceTimersByTime(ms)
    })
  }

  beforeEach(() => {
    vi.useFakeTimers()
  })

  it('畳むと 500ms 後に今のパスへ保存する', () => {
    const { editorViewRef } = renderEditor({ currentFilePath: '/a.md', content: DOC })

    fold(editorViewRef.current!, 2)
    advance(499)
    expect(loadFolds('/a.md')).toEqual([])
    advance(1)
    expect(loadFolds('/a.md')).toEqual(A1)
  })

  it('パスが無ければ保存しない', () => {
    const { rerender, props, editorViewRef } = renderEditor({
      currentFilePath: null,
      content: DOC,
    })

    fold(editorViewRef.current!, 2)
    advance(500)
    expect(localStorage.getItem('mde-fold-state')).toBeNull()

    rerender(<MarkdownEditor {...props} currentFilePath="/b.md" content="other" />)
    advance(500)
    expect(localStorage.getItem('mde-fold-state')).toBeNull()
    expect(loadFolds('/b.md')).toEqual([])
  })

  it('パスと本文が最初から揃っていれば保存値で畳まれて始まる', () => {
    saveFolds('/a.md', A1)

    const { editorViewRef } = renderEditor({ content: DOC, currentFilePath: '/a.md' })

    expect(getFoldState(editorViewRef.current!.state)).toEqual(A1)
  })

  it('ファイルを開くと保存値で畳まれている', () => {
    saveFolds('/a.md', A1)
    const { rerender, props, editorViewRef } = renderEditor({ content: '', currentFilePath: null })

    rerender(<MarkdownEditor {...props} currentFilePath="/a.md" content={DOC} />)

    expect(getFoldState(editorViewRef.current!.state)).toEqual(A1)
  })

  it('パスが先、本文が後に届いても保存値が当たる', () => {
    saveFolds('/a.md', A1)
    const { rerender, props, editorViewRef } = renderEditor({ content: '', currentFilePath: null })

    rerender(<MarkdownEditor {...props} currentFilePath="/a.md" content="" />)
    advance(500)
    expect(loadFolds('/a.md')).toEqual(A1)
    rerender(<MarkdownEditor {...props} currentFilePath="/a.md" content={DOC} />)

    expect(getFoldState(editorViewRef.current!.state)).toEqual(A1)
  })

  it('ファイルを切り替えて戻ると畳みが戻る', () => {
    const { rerender, props, editorViewRef } = renderEditor({
      currentFilePath: '/a.md',
      content: DOC,
    })
    fold(editorViewRef.current!, 2)

    rerender(<MarkdownEditor {...props} currentFilePath="/b.md" content={DOC2} />)
    rerender(<MarkdownEditor {...props} currentFilePath="/a.md" content={DOC} />)

    expect(getFoldState(editorViewRef.current!.state)).toEqual(A1)
  })

  it('切り替え直前の開閉は前のパスに書かれる', () => {
    const { rerender, props, editorViewRef } = renderEditor({
      currentFilePath: '/a.md',
      content: DOC,
    })
    fold(editorViewRef.current!, 2)

    rerender(<MarkdownEditor {...props} currentFilePath="/b.md" content={DOC2} />)

    expect(loadFolds('/a.md')).toEqual(A1)
    expect(loadFolds('/b.md')).toEqual([])
    advance(500)
    expect(loadFolds('/b.md')).toEqual([])
  })

  it('本文が同じままパスが変わり、保存値が無ければ今の畳みを新しいパスへ書く', () => {
    const { rerender, props, editorViewRef } = renderEditor({
      currentFilePath: '/a.md',
      content: DOC,
    })
    fold(editorViewRef.current!, 2)

    rerender(<MarkdownEditor {...props} currentFilePath="/c.md" content={DOC} />)

    expect(loadFolds('/c.md')).toEqual(A1)
    expect(getFoldState(editorViewRef.current!.state)).toEqual(A1)
  })

  it('本文が同じままパスが変わり、保存値があればそれを当てる', () => {
    saveFolds('/c.md', B)
    const { rerender, props, editorViewRef } = renderEditor({
      currentFilePath: '/a.md',
      content: DOC,
    })
    fold(editorViewRef.current!, 2)

    rerender(<MarkdownEditor {...props} currentFilePath="/c.md" content={DOC} />)

    expect(getFoldState(editorViewRef.current!.state)).toEqual(B)
  })

  it('reset にならない本文の差し替えで保存値が消えない', () => {
    const { rerender, props, editorViewRef } = renderEditor({
      currentFilePath: '/a.md',
      content: DOC,
    })
    fold(editorViewRef.current!, 2)
    advance(500)

    rerender(
      <MarkdownEditor {...props} currentFilePath="/a.md" content={DOC.replace('b2', 'b9')} />,
    )
    advance(500)

    expect(loadFolds('/a.md')).toEqual(A1)
  })

  it('アンマウントで書き込み待ちを書き出す', () => {
    const { unmount, editorViewRef } = renderEditor({ currentFilePath: '/a.md', content: DOC })
    fold(editorViewRef.current!, 2)

    unmount()

    expect(loadFolds('/a.md')).toEqual(A1)
  })

  it('pagehide で書き込み待ちを書き出す', () => {
    const { editorViewRef } = renderEditor({ currentFilePath: '/a.md', content: DOC })
    fold(editorViewRef.current!, 2)

    window.dispatchEvent(new Event('pagehide'))

    expect(loadFolds('/a.md')).toEqual(A1)
  })
})
