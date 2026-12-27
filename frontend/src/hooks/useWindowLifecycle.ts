import { useEffect, useRef, useState, type RefObject } from 'react'

import { MARKDOWN_FILE_FILTER } from '../lib/fileFilters'
import { basename } from '../lib/path'
import { labelOfOpenFileKey, windowKeys } from '../lib/storageKeys'
import {
  collectSavedWindows,
  planRestoration,
  prepareNewWindowStorage,
  cleanupOldWindows,
  resolveBackupForPendingFile,
  type BackupData,
} from '../lib/windowRestore'
import { platform } from '../platform'

export interface WindowLifecycleOptions {
  windowName: string
  content: string
  currentFilePath: string | null
  setCurrentFilePath: (path: string | null) => void
  setRestoredContent: (content: string | null) => void
  openFileFromPath: (path: string) => Promise<string | null>
  /** OS から開くよう頼まれたディレクトリの受け取り先 */
  openDirectory: (path: string) => void
  saveFile: (content: string) => Promise<void>
  isEdited: boolean
  getEditorContent: () => string
  getBackup: () => BackupData | null
  clearBackup: () => void
  formatTimestamp: (timestamp: string) => string
  isClosingRef: RefObject<boolean>
}

export function useWindowLifecycle(options: WindowLifecycleOptions) {
  const {
    windowName: windowLabel,
    content,
    currentFilePath,
    setCurrentFilePath,
    setRestoredContent,
    openFileFromPath,
    openDirectory,
    saveFile,
    isEdited,
    getEditorContent,
    getBackup,
    clearBackup,
    formatTimestamp,
    isClosingRef,
  } = options

  const hasCheckedBackup = useRef(false)
  const isHandlingFileDrop = useRef(false)
  const openFilesRef = useRef<((paths: string[]) => Promise<void>) | null>(null)
  const openDirectoryRef = useRef(openDirectory)
  const [startupDone, setStartupDone] = useState(false)
  const lastWindowStamp = useRef(0)
  // このウィンドウにファイルを開いた直後は、再描画まで currentFilePath が古いままで空の Untitled に見える。
  // 続けて開くファイルが同じウィンドウを上書きしないよう、再描画までの間を埋める
  const openedHereRef = useRef(false)
  const openedFilesQueue = useRef<Promise<void>>(Promise.resolve())
  const requestCloseRef = useRef<(() => Promise<void>) | null>(null)

  const isUntitledAndEmpty = () => {
    const hasBackup = getBackup() !== null
    return !openedHereRef.current && !currentFilePath && content.trim().length === 0 && !hasBackup
  }

  useEffect(() => {
    openedHereRef.current = false
  }, [currentFilePath])

  // 複数のウィンドウを続けて開くと同じミリ秒になり得る。ラベルが重なると 1 つのウィンドウしか開かない
  const nextWindowLabel = () => {
    lastWindowStamp.current = Math.max(Date.now(), lastWindowStamp.current + 1)
    return `window-${lastWindowStamp.current}`
  }

  const openNewWindow = async (filePathToOpen?: string) => {
    const newLabel = nextWindowLabel()

    localStorage.setItem(windowKeys(newLabel).newWindow, 'true')

    if (filePathToOpen) {
      localStorage.setItem(windowKeys(newLabel).pendingFile, filePathToOpen)
    }

    await platform.window.open(newLabel)
  }

  const findWindowWithFile = (filePath: string): string | null => {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key === null) continue
      const label = labelOfOpenFileKey(key)
      if (label !== null && localStorage.getItem(key) === filePath) return label
    }
    return null
  }

  /** そのファイルをすでに開いているウィンドウがあれば前面に出す。無ければ false */
  const focusWindowWithFile = async (filePath: string): Promise<boolean> => {
    const existingWindowLabel = findWindowWithFile(filePath)
    if (!existingWindowLabel) return false
    if (existingWindowLabel === windowLabel) return true

    try {
      if (await platform.window.focus(existingWindowLabel)) {
        return true
      }
    } catch (error) {
      console.error('Failed to focus existing window:', error)
    }
    localStorage.removeItem(windowKeys(existingWindowLabel).openFile)
    return false
  }

  /** 1 つは空の Untitled のこのウィンドウに、残りは新しいウィンドウに開く */
  const openFiles = async (paths: string[]) => {
    for (const filePath of new Set(paths)) {
      if (await focusWindowWithFile(filePath)) continue

      if (isUntitledAndEmpty()) {
        openedHereRef.current = (await openFileFromPath(filePath)) !== null
      } else {
        await openNewWindow(filePath)
      }
    }
  }

  const openFileWithCheck = (filePath: string) => openFiles([filePath])

  const openFile = async () => {
    try {
      const selected = await platform.dialog.openFile({
        filters: [MARKDOWN_FILE_FILTER],
      })

      if (selected) {
        await openFileWithCheck(selected)
      }
    } catch (error) {
      console.error('Failed to open file:', error)
    }
  }

  useEffect(() => {
    openFilesRef.current = openFiles
    openDirectoryRef.current = openDirectory
  })

  useEffect(() => {
    if (hasCheckedBackup.current) {
      return
    }

    const checkStartup = async () => {
      const keys = windowKeys(windowLabel)
      const isNewWindow = localStorage.getItem(keys.newWindow)

      if (isNewWindow) {
        localStorage.removeItem(keys.newWindow)
      }

      const pendingFile = localStorage.getItem(keys.pendingFile)

      if (pendingFile) {
        localStorage.removeItem(keys.pendingFile)
        const fileContent = await openFileFromPath(pendingFile)

        const backup = getBackup()
        const resolution = resolveBackupForPendingFile(pendingFile, fileContent, backup)
        if (resolution.action === 'restore-with-path') {
          setRestoredContent(resolution.content)
          setCurrentFilePath(resolution.filePath)
        } else if (resolution.action === 'restore-content') {
          setRestoredContent(resolution.content)
        }
        if (backup) clearBackup()

        return
      }

      if (isNewWindow && !getBackup()) {
        return
      }

      let mainFile: string | null = null

      const backup = getBackup()
      if (backup) {
        if (backup.filePath) {
          let backupMatchesFile = false
          try {
            const fileContent = await platform.fs.readTextFile(backup.filePath)
            backupMatchesFile = fileContent === backup.content
          } catch {
            // File may have been deleted or moved
          }

          if (backupMatchesFile) {
            clearBackup()
            await openFileFromPath(backup.filePath)
            mainFile = backup.filePath
          } else {
            const formattedTime = formatTimestamp(backup.timestamp)
            const fileName = basename(backup.filePath)
            const shouldRestore = await platform.dialog.ask(
              `A backup from your previous session was found.\n\nFile: ${fileName}\nLast saved: ${formattedTime}\n\nDo you want to restore it?`,
              {
                title: 'Restore Backup',
                kind: 'info',
              },
            )

            if (shouldRestore) {
              setRestoredContent(backup.content)
              setCurrentFilePath(backup.filePath)
              mainFile = backup.filePath
            } else {
              clearBackup()
              await openFileFromPath(backup.filePath)
              mainFile = backup.filePath
            }
          }
        } else {
          setRestoredContent(backup.content)
          if (isNewWindow) clearBackup()
        }
      } else {
        const lastFile = localStorage.getItem(keys.lastFile)

        if (lastFile) {
          await openFileFromPath(lastFile)
          mainFile = lastFile
        }
      }

      // Restore other windows (only the main window does this, not restored windows)
      if (!isNewWindow) {
        const allKeys: string[] = []
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i)
          if (key) allKeys.push(key)
        }

        const getItem = (k: string) => localStorage.getItem(k)
        const setItem = (k: string, v: string) => localStorage.setItem(k, v)
        const removeItem = (k: string) => localStorage.removeItem(k)

        const { others } = collectSavedWindows(windowLabel, allKeys, getItem)
        // A page reload (Vite dev reload, for instance) re-runs this startup
        // code while the other windows are still open. Restoring those would
        // duplicate them and wipe the state they keep writing, so only
        // windows that no longer exist are restored.
        const alive = await Promise.all(others.map((w) => platform.window.exists(w.label)))
        const closed = others.filter((_, i) => !alive[i])
        const excludeFiles = new Set<string>()
        if (mainFile) excludeFiles.add(mainFile)

        const actions = planRestoration(closed, excludeFiles)
        for (const action of actions) {
          const newLabel = nextWindowLabel()
          prepareNewWindowStorage(newLabel, action, getItem, setItem)
          await platform.window.open(newLabel)
        }

        cleanupOldWindows(
          closed.map((w) => w.label),
          removeItem,
        )
      }
    }

    hasCheckedBackup.current = true
    void checkStartup().finally(() => setStartupDone(true))
  }, [getBackup, clearBackup, formatTimestamp, setCurrentFilePath, openFileFromPath, windowLabel])

  // 起動時の処理(上の effect)が last-file を読んでから書き換えるよう、この effect は後ろに置く
  useEffect(() => {
    // 閉じている途中に保存して currentFilePath が変わっても書かない(閉じたウィンドウが次の起動で復元される)
    if (isClosingRef.current) return
    const keys = windowKeys(windowLabel)
    if (currentFilePath) {
      localStorage.setItem(keys.lastFile, currentFilePath)
      localStorage.setItem(keys.openFile, currentFilePath)
    } else {
      localStorage.removeItem(keys.lastFile)
      localStorage.removeItem(keys.openFile)
    }
  }, [currentFilePath, windowLabel, isClosingRef])

  const handleCloseWindow = async () => {
    if (isEdited) {
      const fileName = basename(currentFilePath)
      const result = await platform.dialog.choose(
        `Do you want to save the changes you made to "${fileName}"?\n\nYour changes will be lost if you don't save them.`,
        { title: 'Save Changes', buttons: ['Save', 'Revert Changes'], cancel: 'Cancel' },
      )

      if (result === 'Cancel') {
        isClosingRef.current = false
        return
      }
      if (result === 'Save') {
        const editorContent = getEditorContent()
        await saveFile(editorContent)
      } else {
        clearBackup()
      }
    } else {
      clearBackup()
    }

    localStorage.removeItem(windowKeys(windowLabel).openFile)
    localStorage.removeItem(windowKeys(windowLabel).lastFile)

    await platform.window.close()
  }

  /** メニューとウィンドウの閉じるボタンの両方の入口。確認ダイアログの間に重ねて呼ばれても 1 度だけ閉じる */
  const requestClose = async () => {
    if (isClosingRef.current) return
    isClosingRef.current = true
    try {
      await handleCloseWindow()
    } catch (error) {
      console.error('Failed to close window:', error)
      isClosingRef.current = false
    }
  }

  // oxlint-disable-next-line react-compiler/refs
  requestCloseRef.current = requestClose

  useEffect(() => {
    return platform.window.onCloseRequested(async () => {
      await requestCloseRef.current?.()
    })
  }, [])

  useEffect(() => {
    const handleFileDropEvent = async (filePath: string) => {
      if (isHandlingFileDrop.current) {
        return
      }

      isHandlingFileDrop.current = true

      try {
        await openFilesRef.current?.([filePath])
      } finally {
        setTimeout(() => {
          isHandlingFileDrop.current = false
        }, 100)
      }
    }

    return platform.window.onFileDrop(async (paths) => {
      if (paths.length > 0) await handleFileDropEvent(paths[0])
    })
  }, [])

  // 起動時の復元より先に開くと、復元されるファイルと同じウィンドウを取り合う。復元が終わり、
  // その結果が描画されてから受け取る。アプリを起動した依頼は合図より先に届いているので、ここで一度取りに行く
  useEffect(() => {
    if (!startupDone) return

    const takeOpenedFiles = () => {
      // 合図が続けて来ても、前のファイルを開き終えてから次を開く
      openedFilesQueue.current = openedFilesQueue.current.then(async () => {
        try {
          // サイドバーのルートは 1 つなので、まとめて届いたディレクトリは最後のものだけを使う
          const directory = (await platform.window.takeOpenedDirectories()).at(-1)
          if (directory !== undefined) openDirectoryRef.current(directory)
          const paths = await platform.window.takeOpenedFiles()
          if (paths.length > 0) await openFilesRef.current?.(paths)
        } catch (error) {
          console.error('Failed to open files:', error)
        }
      })
    }

    takeOpenedFiles()
    return platform.window.onOpenFiles(takeOpenedFiles)
  }, [startupDone])

  return { openNewWindow, openFileWithCheck, openFile, requestClose }
}
