import type { EditorView } from '@codemirror/view'

import {
  createMarkdownEditor,
  type EditorStatus,
  type FoldState,
  type MarkdownEditor as EditorInstance,
} from '@akiym/mde-editor'
import { type RefObject, useEffect, useRef, useState } from 'react'

import type { FontSettings } from '../hooks/useFontSettings'

import { createDebouncedWriter, type DebouncedWriter } from '../lib/debouncedWriter'
import { platformEditorHost } from '../lib/editorHost'
import { loadFolds, saveFolds } from '../lib/foldStorage'
import { platform } from '../platform'
import { StatusBar } from './StatusBar'

interface MarkdownEditorProps {
  fontSettings: FontSettings
  initialContent: string | null
  isDark: boolean
  content: string
  /** ディスクにある内容。本文がこれと同じになる変更は保存し直さない */
  savedContent: string
  setContent: (content: string) => void
  currentFilePath: string | null
  openFile: () => Promise<void>
  saveFile: (content: string) => Promise<void>
  saveFileAs: (content: string) => Promise<void>
  editorViewRef?: RefObject<EditorView | null>
  saveBackup: (content: string, filePath: string | null) => void
}

type PendingFolds = { path: string | null; folds: FoldState }

interface Writers {
  autoSave: DebouncedWriter<string>
  backup: DebouncedWriter<string>
  folds: DebouncedWriter<PendingFolds>
}

const AUTO_SAVE_DELAY_MS = 1000
const BACKUP_DELAY_MS = 500
const FOLD_SAVE_DELAY_MS = 500

const EMPTY_STATUS: EditorStatus = {
  line: 1,
  column: 1,
  totalLines: 1,
  totalBytes: 0,
  checkboxTotal: 0,
  checkboxChecked: 0,
  checkboxTodo: 0,
  checkboxWarning: 0,
}

export function MarkdownEditor({
  fontSettings,
  initialContent,
  isDark,
  content,
  savedContent,
  setContent,
  currentFilePath,
  openFile,
  saveFile,
  saveFileAs,
  editorViewRef,
  saveBackup,
}: MarkdownEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const editorRef = useRef<EditorInstance | null>(null)
  const setContentRef = useRef(setContent)
  const saveBackupRef = useRef(saveBackup)
  const saveFileRef = useRef(saveFile)
  const openFileRef = useRef(openFile)
  const saveFileAsRef = useRef(saveFileAs)
  const currentFilePathRef = useRef(currentFilePath)
  const [autoSave, setAutoSave] = useState(() => localStorage.getItem('autoSave') !== 'false')
  const autoSaveRef = useRef(autoSave)
  const prevFilePath = useRef(currentFilePath)
  const writersRef = useRef<Writers | null>(null)
  const applyingSavedContentRef = useRef(false)
  const [statusBar, setStatusBar] = useState<EditorStatus>(EMPTY_STATUS)

  useEffect(() => {
    setContentRef.current = setContent
    saveBackupRef.current = saveBackup
    saveFileRef.current = saveFile
    openFileRef.current = openFile
    saveFileAsRef.current = saveFileAs
    currentFilePathRef.current = currentFilePath
    autoSaveRef.current = autoSave
  }, [setContent, saveBackup, saveFile, openFile, saveFileAs, currentFilePath, autoSave])

  useEffect(() => {
    if (initialContent !== null) {
      setContent(initialContent)
    }
  }, [initialContent, setContent])

  useEffect(() => {
    if (!containerRef.current) return

    const writers: Writers = {
      autoSave: createDebouncedWriter(AUTO_SAVE_DELAY_MS, (doc: string) => {
        void saveFileRef.current(doc)
      }),
      backup: createDebouncedWriter(BACKUP_DELAY_MS, (doc: string) =>
        saveBackupRef.current(doc, currentFilePathRef.current),
      ),
      // 開閉を変えたときのファイルに書く。パスが変わるときは、その前に flush する
      folds: createDebouncedWriter<PendingFolds>(FOLD_SAVE_DELAY_MS, ({ path, folds }) => {
        if (path) saveFolds(path, folds)
      }),
    }
    writersRef.current = writers

    const scheduleSave = (doc: string) => {
      // ディスクから読み直した内容を書き戻さない。その 1 秒の間に外で入った次の変更を上書きしてしまう
      if (applyingSavedContentRef.current) {
        writers.autoSave.cancel()
        writers.backup.cancel()
        return
      }
      if (autoSaveRef.current && currentFilePathRef.current) {
        writers.autoSave.schedule(doc)
      } else if (doc.trim().length > 0) {
        writers.backup.schedule(doc)
      }
    }

    const editor = createMarkdownEditor({
      parent: containerRef.current,
      doc: content,
      appearance: { font: fontSettings, dark: isDark },
      host: platformEditorHost,
      filePath: currentFilePath,
      folds: currentFilePath ? loadFolds(currentFilePath) : [],
      onDocChange: (doc) => {
        setContentRef.current(doc)
        scheduleSave(doc)
      },
      onStatusChange: setStatusBar,
      onFoldChange: (folds) => writers.folds.schedule({ path: currentFilePathRef.current, folds }),
    })
    editorRef.current = editor
    if (editorViewRef) {
      editorViewRef.current = editor.view
    }
    editor.focus()
    setStatusBar(editor.getStatus())

    const onPageHide = () => writers.folds.flush()
    window.addEventListener('pagehide', onPageHide)

    return () => {
      window.removeEventListener('pagehide', onPageHide)
      writers.folds.flush()
      writers.autoSave.cancel()
      writers.backup.cancel()
      writersRef.current = null
      editor.destroy()
      editorRef.current = null
      if (editorViewRef) {
        editorViewRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    editorRef.current?.setAppearance({ font: fontSettings, dark: isDark })
  }, [fontSettings, isDark])

  useEffect(() => {
    const editor = editorRef.current
    if (!editor) return

    const filePathChanged = currentFilePath !== prevFilePath.current
    if (filePathChanged) {
      writersRef.current?.folds.flush()
      prevFilePath.current = currentFilePath
      editor.setFilePath(currentFilePath)
    }

    let reset = false
    if (content !== editor.getDoc()) {
      reset = filePathChanged || editor.getDoc().length === 0
      applyingSavedContentRef.current = content === savedContent
      try {
        editor.setDoc(content, {
          reset,
          folds: reset && currentFilePath ? loadFolds(currentFilePath) : [],
        })
      } finally {
        applyingSavedContentRef.current = false
      }
    }

    // 本文が同じままパスだけ変わったとき(別名で保存など)は、setDoc が走らないので開閉を引き継ぐ
    if (filePathChanged && !reset && currentFilePath) {
      const saved = loadFolds(currentFilePath)
      if (saved.length > 0) {
        editor.setFolds(saved)
      } else {
        const current = editor.getFolds()
        if (current.length > 0) saveFolds(currentFilePath, current)
      }
    }
  }, [content, savedContent, currentFilePath])

  useEffect(() => {
    const offs = [
      platform.window.onMenu('menu-open', () => {
        openFileRef.current()
      }),
      platform.window.onMenu('menu-save', () => {
        if (editorRef.current) {
          saveFileRef.current(editorRef.current.getDoc())
        }
      }),
      platform.window.onMenu('menu-save-as', () => {
        if (editorRef.current) {
          saveFileAsRef.current(editorRef.current.getDoc())
        }
      }),
    ]
    return () => offs.forEach((off) => off())
  }, [])

  const handleToggleAutoSave = () => {
    setAutoSave((prev) => {
      const next = !prev
      localStorage.setItem('autoSave', String(next))
      writersRef.current?.autoSave.cancel()
      writersRef.current?.backup.cancel()
      return next
    })
  }

  return (
    <div className="flex flex-col h-screen">
      <div ref={containerRef} className="flex-1 overflow-hidden" />
      <StatusBar
        isDark={isDark}
        currentFilePath={currentFilePath}
        statusBar={statusBar}
        autoSave={autoSave}
        onToggleAutoSave={handleToggleAutoSave}
      />
    </div>
  )
}
