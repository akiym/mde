import { EditorView } from '@codemirror/view'
import { render, screen, act, waitFor, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

import type { MenuEvent } from './platform'
import type { FakePlatform } from './platform/fake'

import App from './App'
import { platform } from './platform'

vi.mock('./platform', async () => {
  const { createFakePlatform } = await import('./platform/fake')
  const { MENU_EVENTS } = await import('./platform/types')
  return { platform: createFakePlatform(), MENU_EVENTS }
})

const fake = platform as FakePlatform

/** Fire a menu event the way the Go side does. */
async function emitMenuEvent(event: MenuEvent) {
  await act(async () => {
    fake.emitMenu(event)
  })
}

beforeEach(() => {
  // jsdom has no matchMedia, which useDarkMode reads on mount.
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
  // jsdom's Range has no getClientRects, which CodeMirror's scrollIntoView measure calls.
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList
  fake.titles.length = 0
  fake.closeCalls = 0
  fake.config.files = {}
  fake.config.openPath = null
  fake.config.askAnswer = false
  fake.config.chooseAnswer = undefined
  fake.config.dirs = undefined
  localStorage.clear()
})

afterEach(() => {
  localStorage.clear()
})

async function renderApp() {
  const view = render(<App />)
  await waitFor(() => expect(fake.titles.length).toBeGreaterThan(0))
  return view
}

const editorView = () => EditorView.findFromDOM(document.querySelector<HTMLElement>('.cm-editor')!)!

async function replaceDoc(text: string) {
  await act(async () => {
    const view = editorView()
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } })
  })
}

async function openSidebarWith(files: Record<string, string>) {
  localStorage.setItem('mde-sidebar-open_main', 'true')
  localStorage.setItem('mde-sidebar-root-dir_main', '/notes')
  localStorage.setItem('mde-sidebar-selected-dir_main', '/notes')
  fake.config.dirs = {
    '/notes': Object.keys(files).map((name) => ({ name, isDirectory: false })),
  }
  for (const [name, content] of Object.entries(files)) {
    await fake.fs.writeTextFile(`/notes/${name}`, content)
  }
}

describe('メニューイベントの配線', () => {
  it('すべてのメニューイベントを購読する', async () => {
    await renderApp()

    for (const event of [
      'menu-settings',
      'menu-new-window',
      'menu-close-window',
      'menu-open-folder',
      'menu-toggle-sidebar',
      'menu-new-file',
      'menu-presentation',
    ] as const) {
      await emitMenuEvent(event)
    }
  })

  it('menu-settingsで設定パネルを開く', async () => {
    await renderApp()
    expect(screen.queryByText('Settings')).not.toBeInTheDocument()

    await emitMenuEvent('menu-settings')

    expect(screen.getByText('Settings')).toBeInTheDocument()
  })

  it('menu-toggle-sidebarでサイドバーを開閉する', async () => {
    await renderApp()
    expect(screen.queryByText('Open Folder...')).not.toBeInTheDocument()

    await emitMenuEvent('menu-toggle-sidebar')
    expect(screen.getByText('Open Folder...')).toBeInTheDocument()

    await emitMenuEvent('menu-toggle-sidebar')
    expect(screen.queryByText('Open Folder...')).not.toBeInTheDocument()
  })

  it('menu-presentationでプレゼンテーションモードを開閉する', async () => {
    await renderApp()

    await emitMenuEvent('menu-presentation')
    expect(screen.getByText('1 / 1')).toBeInTheDocument()

    await emitMenuEvent('menu-presentation')
    expect(screen.queryByText('1 / 1')).not.toBeInTheDocument()
  })

  it('ドロップされたファイルを開く', async () => {
    await renderApp()
    // The fake snapshots config.files at creation, so seed it through the fs API.
    await fake.fs.writeTextFile('/notes/dropped.md', '# Dropped')

    await act(async () => {
      fake.emitFileDrop(['/notes/dropped.md'])
    })

    await waitFor(() => expect(fake.titles).toContain('dropped.md'))
  })

  it('menu-clear-app-dataはGo側の許可ディレクトリも忘れさせる', async () => {
    const reload = vi.fn()
    const location = window.location
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...location, reload },
    })
    try {
      fake.config.askAnswer = true
      fake.forgetAllowedCalls = 0
      await renderApp()
      localStorage.setItem('mde-sidebar-root-dir_main', '/notes')

      await emitMenuEvent('menu-clear-app-data')

      await waitFor(() => expect(fake.forgetAllowedCalls).toBe(1))
      expect(localStorage.getItem('mde-sidebar-root-dir_main')).toBeNull()
      expect(reload).toHaveBeenCalled()
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: location })
    }
  })

  describe('menu-clear-app-dataとノートの設定', () => {
    let reload: ReturnType<typeof vi.fn>
    const location = window.location

    beforeEach(() => {
      reload = vi.fn()
      Object.defineProperty(window, 'location', {
        configurable: true,
        value: { ...location, reload },
      })
      fake.noteResetCalls = 0
    })

    afterEach(() => {
      Object.defineProperty(window, 'location', { configurable: true, value: location })
    })

    it('Clear App Dataでノートの設定も既定に戻す', async () => {
      fake.config.askAnswer = true
      await renderApp()

      await emitMenuEvent('menu-clear-app-data')

      await waitFor(() => expect(reload).toHaveBeenCalled())
      expect(fake.noteResetCalls).toBe(1)
    })

    it('Clear App Dataを断ったらノートの設定を戻さない', async () => {
      fake.config.askAnswer = false
      await renderApp()

      await emitMenuEvent('menu-clear-app-data')

      expect(fake.noteResetCalls).toBe(0)
      expect(reload).not.toHaveBeenCalled()
    })

    it('ノートのresetが失敗してもlocalStorageは消す', async () => {
      const error = vi.spyOn(console, 'error').mockImplementation(() => {})
      vi.spyOn(fake.note, 'reset').mockRejectedValueOnce(new Error('boom'))
      fake.config.askAnswer = true
      await renderApp()
      localStorage.setItem('mde-sidebar-root-dir_main', '/notes')

      await emitMenuEvent('menu-clear-app-data')

      await waitFor(() => expect(reload).toHaveBeenCalled())
      expect(localStorage.getItem('mde-sidebar-root-dir_main')).toBeNull()
      expect(error).toHaveBeenCalled()
      error.mockRestore()
    })
  })

  it('未保存の変更があるときCancelするとクローズ要求を再度受け付ける', async () => {
    localStorage.setItem('backup_content_main', 'unsaved')
    localStorage.setItem('backup_timestamp_main', new Date().toISOString())
    await renderApp()
    await screen.findByText('unsaved')
    const choose = vi.spyOn(fake.dialog, 'choose')

    await act(async () => {
      fake.emitCloseRequested()
    })
    await act(async () => {
      fake.emitCloseRequested()
    })

    expect(choose).toHaveBeenCalledTimes(2)
    expect(fake.closeCalls).toBe(0)
    choose.mockRestore()
    expect(localStorage.getItem('backup_content_main')).toBe('unsaved')
  })
})

describe('ウィンドウを閉じる', () => {
  it('Save を選んで閉じたウィンドウは、次の起動で開き直すファイルを残さない', async () => {
    await fake.fs.writeTextFile('/notes/a.md', 'saved')
    localStorage.setItem('last-file-main', '/notes/a.md')
    await renderApp()
    await screen.findByText('saved')
    await replaceDoc('edited')
    fake.config.chooseAnswer = 'Save'

    // 実アプリでは保存した後の再描画が、閉じる処理(キーの削除)より後に走る。act の中で閉じる処理を
    // 進め切ってから再描画させて、その順序を再現する
    await act(async () => {
      fake.emitCloseRequested()
      await new Promise((r) => setTimeout(r, 0))
    })

    expect(fake.closeCalls).toBe(1)
    expect(localStorage.getItem('last-file-main')).toBeNull()
    expect(localStorage.getItem('main-file')).toBeNull()
  })

  it('メニューから閉じるときも、確認ダイアログの間に重なった閉じる要求では確認を出し直さない', async () => {
    localStorage.setItem('backup_content_main', 'unsaved')
    localStorage.setItem('backup_timestamp_main', new Date().toISOString())
    await renderApp()
    await screen.findByText('unsaved')
    let answer: (label: string) => void = () => {}
    const choose = vi.spyOn(fake.dialog, 'choose').mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = resolve
        }),
    )

    await emitMenuEvent('menu-close-window')
    await act(async () => {
      fake.emitCloseRequested()
    })
    await act(async () => {
      answer('Revert Changes')
    })

    await waitFor(() => expect(fake.closeCalls).toBe(1))
    expect(choose).toHaveBeenCalledTimes(1)
    choose.mockRestore()
  })
})

describe('設定パネル', () => {
  it('閉じるとエディタにフォーカスを戻す', async () => {
    await renderApp()
    await emitMenuEvent('menu-settings')
    const focus = vi.spyOn(editorView(), 'focus')

    fireEvent.click(screen.getByText('×'))

    expect(screen.queryByText('Settings')).not.toBeInTheDocument()
    expect(focus).toHaveBeenCalled()
  })
})

describe('サイドバー', () => {
  it('menu-saveで保存するとサイドバーの一覧を更新する', async () => {
    await openSidebarWith({ 'a.md': '# Alpha' })
    await renderApp()
    await screen.findByText('Alpha')
    await act(async () => {
      fake.emitFileDrop(['/notes/a.md'])
    })
    await waitFor(() => expect(fake.titles).toContain('a.md'))
    fake.config.dirs!['/notes'].push({ name: 'b.md', isDirectory: false })
    await fake.fs.writeTextFile('/notes/b.md', '# Beta')

    await emitMenuEvent('menu-save')

    await screen.findByText('Beta')
    expect(fake.writtenFiles).toContainEqual({ path: '/notes/a.md', contents: '# Alpha' })
  })

  it('menu-new-fileで選択中のディレクトリに新規ファイルを作って開く', async () => {
    await openSidebarWith({})
    await renderApp()

    await emitMenuEvent('menu-new-file')

    await waitFor(() => expect(fake.titles.at(-1)).toMatch(/^\d{14}\.md$/))
  })

  it('未保存の変更があるときファイルを選ぶと保存してから開く', async () => {
    await openSidebarWith({ 'a.md': '# Alpha', 'b.md': '# Beta' })
    fake.config.askAnswer = true
    await renderApp()
    await act(async () => {
      fake.emitFileDrop(['/notes/a.md'])
    })
    await waitFor(() => expect(fake.titles).toContain('a.md'))
    await replaceDoc('draft')
    const ask = vi.spyOn(fake.dialog, 'ask')

    fireEvent.click(await screen.findByText('Beta'))

    await waitFor(() => expect(fake.titles).toContain('b.md'))
    expect(ask).toHaveBeenCalledOnce()
    expect(fake.writtenFiles).toContainEqual({ path: '/notes/a.md', contents: 'draft' })
  })
})

describe('外部での変更', () => {
  const openNote = async (content: string) => {
    await fake.fs.writeTextFile('/notes/a.md', content)
    fake.writtenFiles.length = 0
    await renderApp()
    await act(async () => {
      fake.emitFileDrop(['/notes/a.md'])
    })
    await waitFor(() => expect(fake.titles).toContain('a.md'))
  }

  it('開いているファイルが外で書き換えられたら、カーソルを保ったまま読み込み、書き戻さない', async () => {
    await openNote('one\ntwo\nthree')
    act(() => editorView().dispatch({ selection: { anchor: 5 } }))

    await act(async () => {
      fake.changeFileExternally('/notes/a.md', 'zero\none\ntwo\nthree!')
    })

    await waitFor(() => expect(editorView().state.doc.toString()).toBe('zero\none\ntwo\nthree!'))
    // 「two」の中の同じ位置。前の行が増えた分だけ後ろへずれる
    expect(editorView().state.selection.main.anchor).toBe(10)
    expect(fake.titles.at(-1)).toBe('a.md')
    await new Promise((resolve) => setTimeout(resolve, 1200))
    expect(fake.writtenFiles).toEqual([])
  })

  it('外で消されたら本文を残して未保存にする', async () => {
    await openNote('one')

    await act(async () => {
      fake.removeFileExternally('/notes/a.md')
    })

    await waitFor(() => expect(fake.titles.at(-1)).toBe('a.md — Edited'))
    expect(editorView().state.doc.toString()).toBe('one')
  })
})

describe('ウィンドウタイトル', () => {
  it('ファイルを開いていない場合はUntitledにする', async () => {
    await renderApp()

    await waitFor(() => expect(fake.titles).toContain('Untitled'))
  })

  it('プレゼンテーションモードではタイトルを空にする', async () => {
    await renderApp()

    await emitMenuEvent('menu-presentation')

    await waitFor(() => expect(fake.titles).toContain(''))
  })
})
