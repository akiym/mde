import type { EditorStatus } from '@akiym/mde-editor'

import { CheckboxIcon } from './svg/CheckboxIcon'

interface StatusBarProps {
  isDark: boolean
  currentFilePath: string | null
  statusBar: EditorStatus
  autoSave: boolean
  onToggleAutoSave: () => void
}

export const formatBytes = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function StatusBar({
  isDark,
  currentFilePath,
  statusBar,
  autoSave,
  onToggleAutoSave,
}: StatusBarProps) {
  return (
    <div
      className={`flex items-center gap-4 px-3 py-1 text-xs font-mono border-t overflow-hidden ${
        isDark
          ? 'bg-[#2a2a2a] text-gray-400 border-[#3a3a3a]'
          : 'bg-[#f5f5f5] text-gray-600 border-[#e0e0e0]'
      }`}
    >
      <button
        type="button"
        onClick={onToggleAutoSave}
        className={`shrink-0 flex items-center justify-center cursor-pointer ${
          autoSave
            ? isDark
              ? 'text-[#4da6ff]'
              : 'text-[#0066cc]'
            : isDark
              ? 'text-gray-600'
              : 'text-gray-400'
        }`}
        title={autoSave ? 'Auto Save: ON' : 'Auto Save: OFF'}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="w-3.5 h-3.5"
        >
          <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
          <polyline points="17 21 17 13 7 13 7 21" />
          <polyline points="7 3 7 8 15 8" />
        </svg>
      </button>
      <span className="truncate min-w-0" title={currentFilePath || undefined}>
        {currentFilePath || 'Untitled'}
      </span>
      {statusBar.checkboxTotal > 0 && (
        <span className="flex items-center gap-2 ml-auto shrink-0">
          {statusBar.checkboxTodo > 0 && (
            <span className="flex items-center gap-1">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="w-3.5 h-3.5"
              >
                <circle cx="12" cy="12" r="10" />
                <path d="M12 17v0" strokeLinecap="round" strokeWidth="2.5" />
                <path d="M12 13.5v-1a3 3 0 1 0-3-3" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {statusBar.checkboxTodo}
            </span>
          )}
          {statusBar.checkboxWarning > 0 && (
            <span className="flex items-center gap-1">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="w-3.5 h-3.5"
              >
                <path d="M12 3 L22 20 L2 20 Z" strokeLinejoin="round" />
                <path d="M12 16.5v0" strokeLinecap="round" strokeWidth="2.5" />
                <path d="M12 10v3" strokeLinecap="round" />
              </svg>
              {statusBar.checkboxWarning}
            </span>
          )}
          <span className="flex items-center gap-1">
            <CheckboxIcon className="w-3.5 h-3.5" />
            {statusBar.checkboxChecked}/{statusBar.checkboxTotal}
          </span>
        </span>
      )}
      <span className={`shrink-0 ${statusBar.checkboxTotal === 0 ? 'ml-auto' : ''}`}>
        {statusBar.line}:{statusBar.column}
      </span>
      <span className="shrink-0">
        {statusBar.totalLines} lines, {formatBytes(statusBar.totalBytes)}
      </span>
    </div>
  )
}
