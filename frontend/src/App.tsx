import { EditorView } from '@codemirror/view'
import { useState, useEffect, useRef } from 'react'

import { MarkdownEditor } from './components/MarkdownEditor'
import { PresentationMode } from './components/PresentationMode'
import { SettingsPanel } from './components/SettingsPanel'
import { Sidebar } from './components/Sidebar'
import { useBackup } from './hooks/useBackup'
import { useDarkMode } from './hooks/useDarkMode'
import { useExternalChanges } from './hooks/useExternalChanges'
import { useFileOperations } from './hooks/useFileOperations'
import { useFontSettings } from './hooks/useFontSettings'
import { useSidebar } from './hooks/useSidebar'
import { useWindowLifecycle } from './hooks/useWindowLifecycle'
import { basename } from './lib/path'
import { platform, MENU_EVENTS } from './platform'
import './App.css'

function App() {
  const windowLabel = platform.window.name
  const [isSettingsOpen, setIsSettingsOpen] = useState(false)
  const [restoredContent, setRestoredContent] = useState<string | null>(null)
  const [isPresentationMode, setIsPresentationMode] = useState(false)
  const { settings, updateSettings } = useFontSettings()
  const { saveBackup, getBackup, clearBackup, formatTimestamp } = useBackup(windowLabel)
  const { themeMode, isDark, updateThemeMode } = useDarkMode()
  const {
    currentFilePath,
    setCurrentFilePath,
    content,
    setContent,
    openFileFromPath,
    saveFile,
    saveFileAs,
    isEdited,
    savedContent,
    loadFromDisk,
    isOwnWrite,
    setIsMissing,
  } = useFileOperations(clearBackup)
  const sidebar = useSidebar(windowLabel)
  const editorViewRef = useRef<EditorView | null>(null)
  const isClosingRef = useRef(false)
  const menuHandlersRef = useRef<Record<string, () => void>>({})

  const handleCloseSettings = () => {
    setIsSettingsOpen(false)
    editorViewRef.current?.focus()
  }

  const getEditorContent = () => {
    return editorViewRef.current?.state.doc.toString() || content
  }

  const { saveUnlessChanged } = useExternalChanges({
    filePath: currentFilePath,
    savedContent,
    getEditorContent,
    isOwnWrite,
    loadFromDisk,
    setIsMissing,
    isClosing: () => isClosingRef.current,
  })

  const windowLifecycle = useWindowLifecycle({
    windowName: windowLabel,
    content,
    currentFilePath,
    setCurrentFilePath,
    setRestoredContent,
    openFileFromPath,
    openDirectory: sidebar.openFolderAt,
    saveFile,
    isEdited,
    getEditorContent,
    getBackup,
    clearBackup,
    formatTimestamp,
    isClosingRef,
  })
  const { openNewWindow, openFile, requestClose } = windowLifecycle

  const handleCreateNewFile = async () => {
    if (!sidebar.isOpen || !sidebar.selectedDir) return
    const filePath = await sidebar.createNewFile()
    if (filePath) {
      await openFileFromPath(filePath)
    }
  }

  const handleClearAppData = async () => {
    const shouldClear = await platform.dialog.ask(
      'All settings, backup data, window state will be cleared.\n\nThe application will reload after clearing.',
      {
        title: 'Clear App Data',
        kind: 'warning',
      },
    )

    if (shouldClear) {
      try {
        await platform.fs.forgetAllowedDirectories()
      } catch (error) {
        console.error('Failed to forget allowed directories:', error)
      }
      try {
        await platform.note.reset()
      } catch (error) {
        console.error('Failed to reset note settings:', error)
      }
      localStorage.clear()
      window.location.reload()
    }
  }

  const handleSidebarFileSelect = async (filePath: string) => {
    if (currentFilePath === filePath) return

    if (isEdited) {
      const fileName = basename(currentFilePath)
      const shouldSave = await platform.dialog.ask(
        `Do you want to save the changes you made to "${fileName}"?\n\nYour changes will be lost if you don't save them.`,
        {
          title: 'Save Changes',
          kind: 'warning',
        },
      )

      if (shouldSave) {
        const editorContent = getEditorContent()
        await saveFile(editorContent)
      } else {
        clearBackup()
      }
    }

    await openFileFromPath(filePath)
  }

  // oxlint-disable-next-line react-compiler/refs
  menuHandlersRef.current = {
    'menu-settings': () => setIsSettingsOpen(true),
    'menu-new-window': () => openNewWindow(),
    'menu-close-window': requestClose,
    'menu-reload': () => window.location.reload(),
    'menu-open-folder': sidebar.openFolder,
    'menu-toggle-sidebar': sidebar.toggleSidebar,
    'menu-new-file': handleCreateNewFile,
    'menu-clear-app-data': handleClearAppData,
    'menu-presentation': () => setIsPresentationMode((prev) => !prev),
  }

  useEffect(() => {
    const handled = MENU_EVENTS.filter((e) => e in menuHandlersRef.current)
    const offs = handled.map((event) =>
      platform.window.onMenu(event, () => menuHandlersRef.current[event]?.()),
    )
    return () => offs.forEach((off) => off())
  }, [])

  useEffect(() => {
    const updateWindowTitle = async () => {
      if (isPresentationMode) {
        await platform.window.setTitle('')
        return
      }

      const editedSuffix = isEdited ? ' — Edited' : ''

      await platform.window.setTitle(`${basename(currentFilePath)}${editedSuffix}`)
    }

    updateWindowTitle()
  }, [currentFilePath, isEdited, isPresentationMode])

  const handleSaveFile = async (newContent: string) => {
    await saveUnlessChanged(() => saveFile(newContent))
    if (sidebar.isOpen && sidebar.selectedDir) {
      sidebar.refreshFiles()
    }
  }

  return (
    <div className="app">
      <div className="flex h-screen">
        {sidebar.isOpen && (
          <Sidebar
            windowLabel={windowLabel}
            rootEntry={sidebar.rootEntry}
            files={sidebar.files}
            selectedDir={sidebar.selectedDir}
            selectedFile={currentFilePath}
            onSelectDirectory={sidebar.selectDirectory}
            onSelectFile={handleSidebarFileSelect}
            onToggleDirectoryExpanded={sidebar.toggleDirectoryExpanded}
            onOpenFolder={sidebar.openFolder}
          />
        )}
        <div className="flex-1 min-w-0">
          <MarkdownEditor
            fontSettings={settings}
            initialContent={restoredContent}
            isDark={isDark}
            content={content}
            savedContent={savedContent}
            setContent={setContent}
            currentFilePath={currentFilePath}
            openFile={openFile}
            saveFile={handleSaveFile}
            saveFileAs={saveFileAs}
            editorViewRef={editorViewRef}
            saveBackup={(content, filePath) => {
              if (isClosingRef.current) return
              saveBackup(content, filePath)
            }}
          />
        </div>
      </div>
      {isPresentationMode && (
        <PresentationMode
          content={content}
          isDark={isDark}
          fontSettings={settings}
          currentFilePath={currentFilePath}
          setContent={setContent}
        />
      )}
      <SettingsPanel
        isOpen={isSettingsOpen}
        onClose={handleCloseSettings}
        settings={settings}
        onUpdateSettings={updateSettings}
        themeMode={themeMode}
        onUpdateThemeMode={updateThemeMode}
      />
    </div>
  )
}

export default App
