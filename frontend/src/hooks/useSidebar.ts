import { useState, useEffect, useRef } from 'react'

import type { DirEntry } from '../platform/types'

import { isMarkdownFileName } from '../lib/fileFilters'
import { basename } from '../lib/path'
import { sidebarKey } from '../lib/storageKeys'
import { platform } from '../platform'

export interface DirectoryEntry {
  path: string
  name: string
  children: DirectoryEntry[]
  isExpanded: boolean
  fileCount: number
  hasSubdirectories: boolean
}

export interface FileEntry {
  path: string
  name: string
  title: string
  preview: string
  modifiedAt: number
}

const isVisible = (entry: DirEntry) => !entry.name.startsWith('.')
const isVisibleDir = (entry: DirEntry) => entry.isDirectory && isVisible(entry)
const isMarkdownFile = (entry: DirEntry) =>
  !entry.isDirectory && isVisible(entry) && isMarkdownFileName(entry.name)

async function summarizeDir(
  dirPath: string,
): Promise<{ fileCount: number; hasSubdirectories: boolean }> {
  const entries = await platform.fs.readDir(dirPath).catch(() => [])
  return {
    fileCount: entries.filter(isMarkdownFile).length,
    hasSubdirectories: entries.some(isVisibleDir),
  }
}

async function loadSubdirectories(dirPath: string): Promise<DirectoryEntry[]> {
  try {
    const entries = await platform.fs.readDir(dirPath)
    const dirs = entries.filter(isVisibleDir).sort((a, b) => a.name.localeCompare(b.name))
    return Promise.all(
      dirs.map(async (e) => {
        const childPath = `${dirPath}/${e.name}`
        const { fileCount, hasSubdirectories } = await summarizeDir(childPath)
        return {
          path: childPath,
          name: e.name,
          children: [],
          isExpanded: hasSubdirectories,
          fileCount,
          hasSubdirectories,
        }
      }),
    )
  } catch {
    return []
  }
}

async function loadFilesForDirectory(dirPath: string): Promise<FileEntry[]> {
  try {
    const entries = await platform.fs.readDir(dirPath)
    const files = entries.filter(isMarkdownFile)

    const fileEntries = await Promise.all(
      files.map(async (entry) => {
        const fullPath = `${dirPath}/${entry.name}`
        try {
          const [content, metadata] = await Promise.all([
            platform.fs.readTextFile(fullPath),
            platform.fs.stat(fullPath),
          ])
          const lines = content.split('\n')
          const title = lines[0]?.replace(/^#+\s*/, '').trim() || entry.name
          const preview = lines
            .slice(1)
            .join(' ')
            .replace(/[#*_`~[\]()>-]/g, '')
            .trim()
            .substring(0, 100)
          const modifiedAt = metadata.mtime ?? 0
          return { path: fullPath, name: entry.name, title, preview, modifiedAt }
        } catch {
          return { path: fullPath, name: entry.name, title: entry.name, preview: '', modifiedAt: 0 }
        }
      }),
    )

    return fileEntries.sort((a, b) => b.modifiedAt - a.modifiedAt)
  } catch {
    return []
  }
}

export function useSidebar(windowLabel: string) {
  const openKey = sidebarKey(windowLabel, 'open')
  const rootDirKey = sidebarKey(windowLabel, 'root-dir')
  const selectedDirKey = sidebarKey(windowLabel, 'selected-dir')
  const expandedDirsKey = sidebarKey(windowLabel, 'expanded-dirs')

  const [isOpen, setIsOpen] = useState(() => localStorage.getItem(openKey) === 'true')
  const [rootDir, setRootDir] = useState<string | null>(
    () => localStorage.getItem(rootDirKey) || null,
  )
  const [selectedDir, setSelectedDir] = useState<string | null>(
    () => localStorage.getItem(selectedDirKey) || null,
  )
  const [rootEntry, setRootEntry] = useState<DirectoryEntry | null>(null)
  const [files, setFiles] = useState<FileEntry[]>([])
  const expandedDirsRef = useRef<Set<string>>(
    new Set(JSON.parse(localStorage.getItem(expandedDirsKey) || '[]')),
  )

  const toggleSidebar = () => {
    setIsOpen((prev) => {
      const next = !prev
      localStorage.setItem(openKey, String(next))
      return next
    })
  }

  const refreshFiles = async () => {
    if (!selectedDir) return
    const loaded = await loadFilesForDirectory(selectedDir)
    setFiles(loaded)
  }

  const restoreExpandedEntries = async (
    entries: DirectoryEntry[],
    expanded: Set<string>,
    shouldExpandDefault: boolean,
  ): Promise<DirectoryEntry[]> => {
    return Promise.all(
      entries.map(async (entry) => {
        const shouldExpand = expanded.has(entry.path) || (shouldExpandDefault && entry.isExpanded)
        if (shouldExpand) {
          expanded.add(entry.path)
          const children = await loadSubdirectories(entry.path)
          const expandedChildren = await restoreExpandedEntries(
            children,
            expanded,
            shouldExpandDefault,
          )
          return { ...entry, isExpanded: true, children: expandedChildren }
        }
        return { ...entry, isExpanded: false }
      }),
    )
  }

  const loadDirectoryTree = async (rootPath: string) => {
    const { fileCount, hasSubdirectories } = await summarizeDir(rootPath)

    const topLevel = await loadSubdirectories(rootPath)
    const expanded = expandedDirsRef.current
    const restored = await restoreExpandedEntries(topLevel, expanded, true)
    localStorage.setItem(expandedDirsKey, JSON.stringify([...expanded]))

    const rootName = basename(rootPath, rootPath)
    setRootEntry({
      path: rootPath,
      name: rootName,
      children: restored,
      isExpanded: true,
      fileCount,
      hasSubdirectories,
    })
  }

  useEffect(() => {
    if (rootDir) {
      // The folder was granted when it was picked and Go persists the grant,
      // so a restored root is readable without asking again. The tree load
      // is the external work; the selected-dir fallback follows it so this
      // effect does not set state synchronously.
      loadDirectoryTree(rootDir).finally(() => {
        setSelectedDir((prev) => prev ?? rootDir)
      })
    }
  }, [rootDir])

  useEffect(() => {
    if (selectedDir) {
      loadFilesForDirectory(selectedDir).then(setFiles)
    }
  }, [selectedDir])

  /** すでに許可されたフォルダをルートにする(ダイアログで選ばれたもの、OS から開くよう頼まれたもの) */
  const openFolderAt = (path: string) => {
    setRootDir(path)
    setSelectedDir(path)
    localStorage.setItem(rootDirKey, path)
    localStorage.setItem(selectedDirKey, path)
    expandedDirsRef.current.clear()
    localStorage.setItem(expandedDirsKey, '[]')
    setIsOpen(true)
    localStorage.setItem(openKey, 'true')
  }

  const openFolder = async () => {
    const selected = await platform.dialog.openDirectory()
    if (selected) openFolderAt(selected)
  }

  const selectDirectory = (path: string) => {
    setSelectedDir(path)
    localStorage.setItem(selectedDirKey, path)
  }

  const toggleDirectoryExpanded = async (path: string) => {
    if (!rootEntry) return
    const expanded = expandedDirsRef.current
    const toggleEntry = async (entry: DirectoryEntry): Promise<DirectoryEntry> => {
      if (entry.path === path) {
        if (entry.isExpanded) {
          expanded.delete(path)
          return { ...entry, isExpanded: false, children: [] }
        }
        expanded.add(path)
        const children = await loadSubdirectories(path)
        const restoredChildren = await restoreExpandedEntries(children, expanded, false)
        return { ...entry, isExpanded: true, children: restoredChildren }
      }
      if (entry.children.length > 0) {
        const updatedChildren = await Promise.all(entry.children.map(toggleEntry))
        return { ...entry, children: updatedChildren }
      }
      return entry
    }
    const updated = await toggleEntry(rootEntry)
    setRootEntry(updated)
    localStorage.setItem(expandedDirsKey, JSON.stringify([...expanded]))
  }

  const createNewFile = async (): Promise<string | null> => {
    if (!selectedDir) return null
    const now = new Date()
    const fileName = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}${String(now.getHours()).padStart(2, '0')}${String(now.getMinutes()).padStart(2, '0')}${String(now.getSeconds()).padStart(2, '0')}.md`
    const filePath = `${selectedDir}/${fileName}`
    await platform.fs.writeTextFile(filePath, '')
    await refreshFiles()
    return filePath
  }

  return {
    isOpen,
    rootDir,
    rootEntry,
    selectedDir,
    files,
    toggleSidebar,
    openFolder,
    openFolderAt,
    selectDirectory,
    toggleDirectoryExpanded,
    createNewFile,
    refreshFiles,
  }
}
