import {
  blockquotePlugin,
  bulletListPlugin,
  checkboxPlugin,
  codeFenceBackgroundPlugin,
  currentFilePathField,
  editorHost,
  imagePlugin,
  linkPlugin,
  urlPlugin,
  editorFocusField,
  editorFocusTracker,
  headingPlugin,
  horizontalRulePlugin,
  inlineMarkPlugin,
  mathPlugin,
  mermaidPlugin,
  tablePlugin,
  createEditorTheme,
  markdownHighlighter,
  markdownLanguage,
} from '@akiym/mde-editor'
import { defaultKeymap, history, historyKeymap, indentWithTab } from '@codemirror/commands'
import { syntaxHighlighting, indentUnit } from '@codemirror/language'
import { EditorState } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { useEffect, useRef, useState } from 'react'

import type { FontSettings } from '../hooks/useFontSettings'

import { platformEditorHost } from '../lib/editorHost'
import { joinPages, splitPages } from './presentationPages'

interface PresentationModeProps {
  content: string
  isDark: boolean
  fontSettings: FontSettings
  currentFilePath: string | null
  setContent: (content: string) => void
}

export function PresentationMode({
  content,
  isDark,
  fontSettings,
  currentFilePath,
  setContent,
}: PresentationModeProps) {
  const [currentPage, setCurrentPage] = useState(0)
  const editorRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<EditorView | null>(null)
  const createPageStateRef = useRef<((doc: string, focused: boolean) => EditorState) | null>(null)
  const [split] = useState(() => splitPages(content))
  const pagesRef = useRef(split.pages)
  const currentPageRef = useRef(0)
  const setContentRef = useRef(setContent)

  useEffect(() => {
    setContentRef.current = setContent
  }, [setContent])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) return

      if (e.key === 'Escape') {
        e.preventDefault()
        viewRef.current?.contentDOM.blur()
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        e.stopPropagation()
        setCurrentPage((p) => Math.min(p + 1, pagesRef.current.length - 1))
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        e.stopPropagation()
        setCurrentPage((p) => Math.max(p - 1, 0))
      }
    }

    document.addEventListener('keydown', handleKeyDown, true)
    return () => document.removeEventListener('keydown', handleKeyDown, true)
  }, [])

  useEffect(() => {
    if (!editorRef.current) return

    const extensions = [
      editorHost.of(platformEditorHost),
      editorFocusTracker,
      markdownLanguage(),
      history(),
      indentUnit.of('  '),
      EditorView.lineWrapping,
      urlPlugin,
      checkboxPlugin,
      linkPlugin,
      horizontalRulePlugin,
      headingPlugin,
      blockquotePlugin,
      bulletListPlugin,
      inlineMarkPlugin,
      imagePlugin,
      mathPlugin,
      mermaidPlugin,
      tablePlugin,
      codeFenceBackgroundPlugin,
      keymap.of([indentWithTab, ...defaultKeymap, ...historyKeymap]),
      createEditorTheme(fontSettings, isDark),
      syntaxHighlighting(markdownHighlighter),
      EditorView.theme({
        '.cm-gutters': { display: 'none' },
      }),
      EditorView.updateListener.of((update) => {
        if (!update.docChanged) return
        pagesRef.current[currentPageRef.current] = update.state.doc.toString()
        setContentRef.current(joinPages({ ...split, pages: pagesRef.current }))
      }),
    ]
    // ページを送るたびに状態ごと作り直し、Undo の履歴を空から始める。作り直さないと、ページの切り替えや
    // 前のページの編集が Undo で表示中のページに当たり、別のページの内容に置き換わる
    const createPageState = (doc: string, focused: boolean) =>
      EditorState.create({
        doc,
        extensions: [
          ...extensions,
          editorFocusField.init(() => focused),
          currentFilePathField.init(() => currentFilePath),
        ],
      })
    createPageStateRef.current = createPageState

    const view = new EditorView({
      state: createPageState(pagesRef.current[currentPageRef.current] || '', false),
      parent: editorRef.current,
    })
    viewRef.current = view

    return () => {
      view.destroy()
      viewRef.current = null
    }
  }, [])

  useEffect(() => {
    const view = viewRef.current
    const createPageState = createPageStateRef.current
    if (!view || !createPageState || currentPageRef.current === currentPage) return
    currentPageRef.current = currentPage
    view.setState(createPageState(pagesRef.current[currentPage] || '', view.hasFocus))
    view.dispatch({ effects: EditorView.scrollIntoView(0) })
  }, [currentPage])

  return (
    <div
      className="fixed inset-0 z-[9999] flex flex-col"
      style={{ backgroundColor: isDark ? '#1f1f1f' : '#ffffff' }}
    >
      <div ref={editorRef} className="flex-1 overflow-hidden" />
      <div
        className="text-center py-2 text-sm select-none"
        style={{ color: isDark ? '#888888' : '#666666' }}
      >
        {currentPage + 1} / {split.pages.length}
      </div>
    </div>
  )
}
