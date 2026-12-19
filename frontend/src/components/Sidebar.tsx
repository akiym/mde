import type { DirectoryEntry, FileEntry } from '../hooks/useSidebar'

import { useStoredSettings } from '../hooks/useStoredSettings'
import { sidebarKey } from '../lib/storageKeys'
import { DirectoryTree } from './DirectoryTree'
import { FileList } from './FileList'
import { ResizeHandle } from './ResizeHandle'

interface SidebarProps {
  windowLabel: string
  rootEntry: DirectoryEntry | null
  files: FileEntry[]
  selectedDir: string | null
  selectedFile: string | null
  onSelectDirectory: (path: string) => void
  onSelectFile: (path: string) => void
  onToggleDirectoryExpanded: (path: string) => void
  onOpenFolder: () => void
}

interface PaneWidths {
  directories: number
  files: number
}

const DEFAULT_WIDTHS: PaneWidths = { directories: 176, files: 256 }
const MIN_WIDTH = 120
const MAX_WIDTH = 600

const clampWidth = (width: number) => Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(width)))

export function Sidebar({
  windowLabel,
  rootEntry,
  files,
  selectedDir,
  selectedFile,
  onSelectDirectory,
  onSelectFile,
  onToggleDirectoryExpanded,
  onOpenFolder,
}: SidebarProps) {
  const { settings: widths, updateSettings: updateWidths } = useStoredSettings(
    sidebarKey(windowLabel, 'widths'),
    DEFAULT_WIDTHS,
  )

  const pane = (name: keyof PaneWidths, label: string, children: React.ReactNode) => (
    <>
      <div data-testid={`sidebar-${name}`} className="shrink-0" style={{ width: widths[name] }}>
        {children}
      </div>
      <ResizeHandle
        label={label}
        width={widths[name]}
        onResize={(width) => updateWidths({ [name]: clampWidth(width) })}
        onReset={() => updateWidths({ [name]: DEFAULT_WIDTHS[name] })}
      />
    </>
  )

  return (
    <div className="flex h-full shrink-0 border-r border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-900/50">
      {pane(
        'directories',
        'Resize directories',
        <DirectoryTree
          rootEntry={rootEntry}
          selectedDir={selectedDir}
          onSelectDirectory={onSelectDirectory}
          onToggleDirectoryExpanded={onToggleDirectoryExpanded}
          onOpenFolder={onOpenFolder}
        />,
      )}
      {pane(
        'files',
        'Resize files',
        <FileList files={files} selectedFile={selectedFile} onSelectFile={onSelectFile} />,
      )}
    </div>
  )
}
