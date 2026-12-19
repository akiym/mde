import { useMemo, useState } from 'react'

import type { FileEntry } from '../hooks/useSidebar'

interface FileListProps {
  files: FileEntry[]
  selectedFile: string | null
  onSelectFile: (path: string) => void
}

export function formatDate(timestamp: number): string {
  if (timestamp === 0) return ''
  const date = new Date(timestamp)
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  const h = String(date.getHours()).padStart(2, '0')
  const min = String(date.getMinutes()).padStart(2, '0')
  return `${y}/${m}/${d} ${h}:${min}`
}

export function FileList({ files, selectedFile, onSelectFile }: FileListProps) {
  const [searchQuery, setSearchQuery] = useState('')

  const filteredFiles = useMemo(() => {
    if (!searchQuery) return files
    const query = searchQuery.toLowerCase()
    return files.filter(
      (file) =>
        file.title.toLowerCase().includes(query) ||
        file.name.toLowerCase().includes(query) ||
        file.preview.toLowerCase().includes(query),
    )
  }, [files, searchQuery])

  return (
    <div className="flex h-full flex-col">
      <div className="border-b border-gray-200 px-2 py-1 dark:border-gray-700">
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search..."
          className="w-full bg-transparent px-1 py-0.5 text-xs text-gray-800 placeholder-gray-400 outline-none dark:text-gray-200 dark:placeholder-gray-500"
        />
      </div>
      {filteredFiles.length === 0 ? (
        <div className="flex items-center justify-center flex-1 text-sm text-gray-400 dark:text-gray-500 p-4">
          {files.length === 0 ? 'No files' : 'No results'}
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto">
          {filteredFiles.map((file) => {
            const isSelected = selectedFile === file.path
            return (
              <div
                key={file.path}
                className={`cursor-pointer px-3 py-2 border-b border-gray-100 dark:border-gray-800 ${
                  isSelected ? 'bg-blue-500/20' : 'hover:bg-gray-50 dark:hover:bg-gray-800/50'
                }`}
                onClick={() => onSelectFile(file.path)}
              >
                <div
                  className={`text-sm font-semibold truncate ${
                    isSelected
                      ? 'text-blue-700 dark:text-blue-300'
                      : 'text-gray-900 dark:text-gray-100'
                  }`}
                >
                  {file.title}
                </div>
                <div className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                  {formatDate(file.modifiedAt)}
                </div>
                {file.preview && (
                  <div className="text-xs text-gray-400 dark:text-gray-500 truncate mt-0.5">
                    {file.preview}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
