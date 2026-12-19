import { useRef, useState } from 'react'

import { MARKDOWN_FILE_FILTER } from '../lib/fileFilters'
import { platform } from '../platform'

export function checkHasUnsavedChanges(content: string, savedContent: string): boolean {
  return content.trim().length > 0 && content !== savedContent
}

export function useFileOperations(clearBackup: () => void) {
  const [currentFilePath, setCurrentFilePath] = useState<string | null>(null)
  const [content, setContent] = useState('')
  const [savedContent, setSavedContent] = useState('')
  // ファイルが外で消されたとき。本文は保存済みの内容と同じでも、ディスクには無い
  const [isMissing, setIsMissing] = useState(false)
  // 書き込みの完了より先に外部変更の確認が走っても、自分の保存だと分かるようにする
  const lastWrittenRef = useRef<string | null>(null)

  const isEdited = isMissing || checkHasUnsavedChanges(content, savedContent)

  const openFileFromPath = async (filePath: string): Promise<string | null> => {
    try {
      // Access to the file was granted by whoever produced the path:
      // the Go dialog, the Go drop handler, or an earlier session (persisted).
      const fileContent = await platform.fs.readTextFile(filePath)
      setContent(fileContent)
      setSavedContent(fileContent)
      setIsMissing(false)
      setCurrentFilePath(filePath)
      return fileContent
    } catch (error) {
      console.error('Failed to open file from path:', error)
      return null
    }
  }

  const saveFileAs = async (newContent: string) => {
    try {
      const selected = await platform.dialog.saveFile({
        filters: [MARKDOWN_FILE_FILTER],
      })

      if (selected) {
        lastWrittenRef.current = newContent
        await platform.fs.writeTextFile(selected, newContent)
        setCurrentFilePath(selected)
        setSavedContent(newContent)
        setIsMissing(false)
        clearBackup()
      }
    } catch (error) {
      console.error('Failed to save file as:', error)
    }
  }

  const saveFile = async (newContent: string) => {
    try {
      if (currentFilePath) {
        lastWrittenRef.current = newContent
        await platform.fs.writeTextFile(currentFilePath, newContent)
        setSavedContent(newContent)
        setIsMissing(false)
        clearBackup()
      } else {
        await saveFileAs(newContent)
      }
    } catch (error) {
      console.error('Failed to save file:', error)
    }
  }

  const loadFromDisk = (diskContent: string) => {
    setContent(diskContent)
    setSavedContent(diskContent)
    setIsMissing(false)
    clearBackup()
  }

  const isOwnWrite = (diskContent: string) => diskContent === lastWrittenRef.current

  return {
    savedContent,
    loadFromDisk,
    isOwnWrite,
    setIsMissing,
    currentFilePath,
    setCurrentFilePath,
    content,
    setContent,
    openFileFromPath,
    saveFile,
    saveFileAs,
    isEdited,
  }
}
