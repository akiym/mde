import { EditorView } from '@codemirror/view'
import { render, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

import type { FakePlatform } from './platform/fake'

import { NoteApp } from './NoteApp'
import { platform } from './platform'

vi.mock('./platform', async () => {
  const { createFakePlatform } = await import('./platform/fake')
  const { NOTE_WINDOW_NAME, DEFAULT_NOTE_HOTKEY, MENU_EVENTS } = await import('./platform/types')
  return {
    platform: createFakePlatform(),
    NOTE_WINDOW_NAME,
    DEFAULT_NOTE_HOTKEY,
    MENU_EVENTS,
  }
})

const fake = platform as FakePlatform
const KEY = 'mde-note-content'

function content(container: HTMLElement): HTMLElement {
  return container.querySelector('.cm-content') as HTMLElement
}

function viewOf(container: HTMLElement): EditorView {
  return EditorView.findFromDOM(container)!
}

function type(container: HTMLElement, text: string) {
  const view = viewOf(container)
  act(() => {
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } })
  })
}

beforeEach(() => {
  // jsdom に matchMedia が無く、useDarkMode がマウント時に読む
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
  // CodeMirror の scrollIntoView の計測が Range.getClientRects を呼ぶ
  Range.prototype.getClientRects = () => [] as unknown as DOMRectList
  localStorage.clear()
  fake.noteHideCalls = 0
  fake.writtenFiles.length = 0
  fake.openedWindows.length = 0
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  localStorage.clear()
})

describe('NoteApp', () => {
  it('保存済みの本文を復元する', () => {
    localStorage.setItem(KEY, 'hello')
    const { container } = render(<NoteApp />)

    expect(content(container).textContent).toBe('hello')
  })

  it('入力から 500ms 後に保存する', () => {
    const { container } = render(<NoteApp />)
    type(container, 'abc')

    act(() => {
      vi.advanceTimersByTime(499)
    })
    expect(localStorage.getItem(KEY)).toBeNull()
    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(localStorage.getItem(KEY)).toBe('abc')
  })

  it('連続入力は最後の 1 回だけ保存する', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    const { container } = render(<NoteApp />)
    setItem.mockClear()
    type(container, 'a')
    act(() => {
      vi.advanceTimersByTime(300)
    })
    type(container, 'ab')
    act(() => {
      vi.advanceTimersByTime(300)
    })
    type(container, 'abc')
    act(() => {
      vi.advanceTimersByTime(500)
    })

    const noteWrites = setItem.mock.calls.filter(([k]) => k === KEY)
    expect(noteWrites).toEqual([[KEY, 'abc']])
    setItem.mockRestore()
  })

  it('Clear App Data で本文を空にする', () => {
    const { container } = render(<NoteApp />)
    type(container, 'abc')

    act(() => {
      localStorage.clear()
      window.dispatchEvent(new StorageEvent('storage', { key: null }))
    })
    expect(content(container).textContent).toBe('')
    act(() => {
      vi.advanceTimersByTime(500)
    })
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('ほかのキーの storage イベントでは本文を変えない', () => {
    localStorage.setItem(KEY, 'keep')
    const { container } = render(<NoteApp />)

    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', { key: 'mde-font-settings', newValue: '{}' }),
      )
    })
    expect(content(container).textContent).toBe('keep')
  })

  it('menu-close-window でノートを隠す', () => {
    render(<NoteApp />)

    act(() => fake.emitMenu('menu-close-window'))
    expect(fake.noteHideCalls).toBe(1)
  })

  it('ほかのメニューイベントは何もしない', () => {
    render(<NoteApp />)

    expect(() => {
      act(() => {
        fake.emitMenu('menu-save')
        fake.emitMenu('menu-open')
        fake.emitMenu('menu-settings')
      })
    }).not.toThrow()
    expect(fake.writtenFiles).toEqual([])
    expect(fake.openedWindows).toEqual([])
    expect(fake.noteHideCalls).toBe(0)
  })

  it('表示されたらエディタにフォーカスする', () => {
    const { container } = render(<NoteApp />)
    act(() => {
      ;(document.activeElement as HTMLElement | null)?.blur()
      document.body.focus()
    })
    expect(document.activeElement).not.toBe(content(container))

    act(() => fake.emitNoteShown())
    expect(document.activeElement).toBe(content(container))
  })

  it('アンマウント時に保存待ちの本文を書き出す', () => {
    const { container, unmount } = render(<NoteApp />)
    type(container, 'pending')
    expect(localStorage.getItem(KEY)).toBeNull()

    unmount()
    expect(localStorage.getItem(KEY)).toBe('pending')
  })

  it.each([
    ['window の blur', () => window.dispatchEvent(new Event('blur'))],
    ['pagehide', () => window.dispatchEvent(new Event('pagehide'))],
  ])('%s で保存待ちの本文を書き出す', (_, fire) => {
    const { container } = render(<NoteApp />)
    type(container, 'pending')

    act(fire)
    expect(localStorage.getItem(KEY)).toBe('pending')
  })

  it('隠れたら保存待ちの本文を書き出し、見えているあいだは待つ', () => {
    const { container } = render(<NoteApp />)
    type(container, 'pending')
    const visibility = vi.spyOn(document, 'visibilityState', 'get')

    visibility.mockReturnValue('visible')
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(localStorage.getItem(KEY)).toBeNull()

    visibility.mockReturnValue('hidden')
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })
    expect(localStorage.getItem(KEY)).toBe('pending')
    visibility.mockRestore()
  })

  it('書き出しのあとはタイマーで二重に保存しない', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    const { container } = render(<NoteApp />)
    setItem.mockClear()
    type(container, 'abc')

    act(() => {
      window.dispatchEvent(new Event('blur'))
      vi.advanceTimersByTime(500)
    })
    expect(setItem.mock.calls.filter(([k]) => k === KEY)).toEqual([[KEY, 'abc']])
    setItem.mockRestore()
  })

  it('Clear App Data のあとの blur で消した本文を書き戻さない', () => {
    const { container } = render(<NoteApp />)
    type(container, 'abc')

    act(() => {
      localStorage.clear()
      window.dispatchEvent(new StorageEvent('storage', { key: null }))
      window.dispatchEvent(new Event('blur'))
    })
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  describe('フォントサイズ', () => {
    const SIZE_KEY = 'mde-note-font-size'
    const fontSize = (container: HTMLElement) =>
      (container.querySelector('.cm-editor') as HTMLElement).style.getPropertyValue(
        '--mde-font-size',
      )
    const press = (key: string) => {
      act(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key, ctrlKey: true, cancelable: true }))
      })
    }

    it('既定は 13px', () => {
      const { container } = render(<NoteApp />)

      expect(fontSize(container)).toBe('13px')
    })

    it('エディタのフォントサイズ設定には従わない', () => {
      localStorage.setItem(
        'mde-font-settings',
        JSON.stringify({ fontFamily: '"Menlo"', fontSize: 30, lineHeight: 1.3 }),
      )
      const { container } = render(<NoteApp />)

      expect(fontSize(container)).toBe('13px')
    })

    it('Ctrl+= と Ctrl+- で 1px ずつ変わり、保存される', () => {
      const { container } = render(<NoteApp />)

      press('=')
      press('=')
      expect(fontSize(container)).toBe('15px')
      expect(localStorage.getItem(SIZE_KEY)).toBe('15')

      press('-')
      expect(fontSize(container)).toBe('14px')
      expect(localStorage.getItem(SIZE_KEY)).toBe('14')
    })

    it('Ctrl+0 で 13px に戻る', () => {
      localStorage.setItem(SIZE_KEY, '20')
      const { container } = render(<NoteApp />)
      expect(fontSize(container)).toBe('20px')

      press('0')

      expect(fontSize(container)).toBe('13px')
    })

    it('ズームのキーは既定の動作を止め、ほかのキーは止めない', () => {
      render(<NoteApp />)
      const zoom = new KeyboardEvent('keydown', { key: '=', ctrlKey: true, cancelable: true })
      const other = new KeyboardEvent('keydown', { key: 'w', ctrlKey: true, cancelable: true })

      act(() => {
        window.dispatchEvent(zoom)
        window.dispatchEvent(other)
      })

      expect(zoom.defaultPrevented).toBe(true)
      expect(other.defaultPrevented).toBe(false)
    })

    it('Clear App Data で 13px に戻り、書き戻さない', () => {
      localStorage.setItem(SIZE_KEY, '20')
      const { container } = render(<NoteApp />)

      act(() => {
        localStorage.clear()
        window.dispatchEvent(new StorageEvent('storage', { key: null }))
      })

      expect(fontSize(container)).toBe('13px')
      expect(localStorage.getItem(SIZE_KEY)).toBeNull()
    })
  })
})
