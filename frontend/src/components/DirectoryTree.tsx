import type { DirectoryEntry } from '../hooks/useSidebar'

import { DisclosureTriangle } from './svg/DisclosureTriangle'

interface DirectoryTreeProps {
  rootEntry: DirectoryEntry | null
  selectedDir: string | null
  onSelectDirectory: (path: string) => void
  onToggleDirectoryExpanded: (path: string) => void
  onOpenFolder: () => void
}

function DirectoryItem({
  entry,
  selectedDir,
  onSelectDirectory,
  onToggleDirectoryExpanded,
  depth,
}: {
  entry: DirectoryEntry
  selectedDir: string | null
  onSelectDirectory: (path: string) => void
  onToggleDirectoryExpanded: (path: string) => void
  depth: number
}) {
  const isSelected = selectedDir === entry.path
  return (
    <div>
      <div
        className={`flex items-center cursor-pointer py-1 px-2 text-sm ${
          isSelected
            ? 'bg-blue-500/20 text-blue-700 dark:text-blue-300'
            : 'text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800'
        }`}
        style={{ paddingLeft: `${depth * 12 + 8}px` }}
        onClick={() => onSelectDirectory(entry.path)}
      >
        {entry.hasSubdirectories ? (
          <button
            className="mr-1 shrink-0 text-gray-400"
            onClick={(e) => {
              e.stopPropagation()
              onToggleDirectoryExpanded(entry.path)
            }}
          >
            <DisclosureTriangle expanded={entry.isExpanded} className="w-3 h-3" />
          </button>
        ) : (
          <span className="mr-1 w-3 shrink-0" />
        )}
        <span className="truncate flex-1">{entry.name}</span>
        <span className="ml-1 text-xs text-gray-400 dark:text-gray-500 shrink-0">
          {entry.fileCount}
        </span>
      </div>
      {entry.isExpanded &&
        entry.children.map((child) => (
          <DirectoryItem
            key={child.path}
            entry={child}
            selectedDir={selectedDir}
            onSelectDirectory={onSelectDirectory}
            onToggleDirectoryExpanded={onToggleDirectoryExpanded}
            depth={depth + 1}
          />
        ))}
    </div>
  )
}

export function DirectoryTree({
  rootEntry,
  selectedDir,
  onSelectDirectory,
  onToggleDirectoryExpanded,
  onOpenFolder,
}: DirectoryTreeProps) {
  if (!rootEntry) {
    return (
      <div className="flex items-center justify-center h-full p-4">
        <button
          onClick={onOpenFolder}
          className="px-3 py-2 text-sm bg-blue-500 text-white rounded hover:bg-blue-600"
        >
          Open Folder...
        </button>
      </div>
    )
  }

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="flex-1 overflow-y-auto">
        <DirectoryItem
          entry={rootEntry}
          selectedDir={selectedDir}
          onSelectDirectory={onSelectDirectory}
          onToggleDirectoryExpanded={onToggleDirectoryExpanded}
          depth={0}
        />
      </div>
    </div>
  )
}
