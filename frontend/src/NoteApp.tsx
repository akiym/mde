import { createMarkdownEditor, type MarkdownEditor as EditorInstance } from '@akiym/mde-editor'
import { useEffect, useRef, useState } from 'react'

import './App.css'
import { useDarkMode } from './hooks/useDarkMode'
import { useFontSettings } from './hooks/useFontSettings'
import { createDebouncedWriter } from './lib/debouncedWriter'
import { platformEditorHost } from './lib/editorHost'
import { isMac } from './lib/isMac'
import {
  applyNoteZoom,
  DEFAULT_NOTE_FONT_SIZE,
  NOTE_FONT_SIZE_KEY,
  noteZoomFromKeyEvent,
  parseNoteFontSize,
} from './lib/noteFontSize'
import { NOTE_CONTENT_KEY, NOTE_SAVE_DELAY_MS } from './lib/noteStorage'
import { platform } from './platform'

export function NoteApp() {
  const containerRef = useRef<HTMLDivElement>(null)
  const editorRef = useRef<EditorInstance | null>(null)
  const { settings } = useFontSettings()
  const { isDark } = useDarkMode()
  // フォントと行高さはエディタの設定に従い、大きさだけノート専用にする(走り書きには本文用の 18px が大きい)
  const [fontSize, setFontSize] = useState(() =>
    parseNoteFontSize(localStorage.getItem(NOTE_FONT_SIZE_KEY)),
  )
  const fontSizeRef = useRef(fontSize)
  const appearanceRef = useRef({ font: { ...settings, fontSize }, dark: isDark })

  useEffect(() => {
    if (!containerRef.current) return

    const saver = createDebouncedWriter<string>(NOTE_SAVE_DELAY_MS, (doc) =>
      localStorage.setItem(NOTE_CONTENT_KEY, doc),
    )
    const flush = () => saver.flush()

    const editor = createMarkdownEditor({
      parent: containerRef.current,
      doc: localStorage.getItem(NOTE_CONTENT_KEY) ?? '',
      appearance: appearanceRef.current,
      host: platformEditorHost,
      filePath: null,
      lineNumbers: false,
      folding: false,
      onDocChange: (doc) => saver.schedule(doc),
    })
    editorRef.current = editor
    editor.focus()

    // scrollbar-gutter: stable で確保される幅。重ねて描く設定(macOS の既定)では 0
    const scroller = editor.view.scrollDOM
    containerRef.current.style.setProperty(
      '--note-scrollbar-width',
      `${scroller.offsetWidth - scroller.clientWidth}px`,
    )

    // 本文の削除は Clear App Data 由来。保存待ちが残っていると消した本文が書き戻される
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || (e.key === NOTE_CONTENT_KEY && e.newValue === null)) {
        saver.cancel()
        editor.setDoc('', { reset: true })
      }
      if (e.key === null) {
        fontSizeRef.current = DEFAULT_NOTE_FONT_SIZE
        setFontSize(DEFAULT_NOTE_FONT_SIZE)
      }
    }
    window.addEventListener('storage', onStorage)

    const onKeyDown = (e: KeyboardEvent) => {
      const zoom = noteZoomFromKeyEvent(e, isMac)
      if (!zoom) return
      // webview 自体の拡大縮小に渡さない
      e.preventDefault()
      const next = applyNoteZoom(fontSizeRef.current, zoom)
      fontSizeRef.current = next
      localStorage.setItem(NOTE_FONT_SIZE_KEY, String(next))
      setFontSize(next)
    }
    window.addEventListener('keydown', onKeyDown, true)

    // 隠しても破棄されないので、アンマウント時の書き出しだけでは終了直前の入力が残らない
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('blur', flush)
    window.addEventListener('pagehide', flush)

    const offs = [
      platform.window.onMenu('menu-close-window', () => {
        void platform.note.hide()
      }),
      platform.note.onShown(() => editor.focus()),
    ]

    return () => {
      offs.forEach((off) => off())
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('keydown', onKeyDown, true)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('blur', flush)
      window.removeEventListener('pagehide', flush)
      flush()
      editor.destroy()
      editorRef.current = null
    }
  }, [])

  useEffect(() => {
    editorRef.current?.setAppearance({ font: { ...settings, fontSize }, dark: isDark })
  }, [settings, fontSize, isDark])

  return (
    <div className="h-screen flex flex-col bg-white dark:bg-[#1f1f1f]">
      {/* ウィンドウをドラッグする場所。ネイティブ側の InvisibleTitleBarHeight と揃える */}
      <div className="shrink-0" style={{ height: 'var(--note-drag-height)' }} />
      <div ref={containerRef} className="note-editor flex-1 overflow-hidden" />
    </div>
  )
}
