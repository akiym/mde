import { useEffect } from 'react'

import type { ThemeMode } from '../hooks/useDarkMode'
import type { FontSettings } from '../hooks/useFontSettings'

import { isMac } from '../lib/isMac'
import { NoteHotkeySetting } from './NoteHotkeySetting'

interface SettingsPanelProps {
  isOpen: boolean
  onClose: () => void
  settings: FontSettings
  onUpdateSettings: (settings: Partial<FontSettings>) => void
  themeMode: ThemeMode
  onUpdateThemeMode: (mode: ThemeMode) => void
}

export function SettingsPanel({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  themeMode,
  onUpdateThemeMode,
}: SettingsPanelProps) {
  useEffect(() => {
    if (!isOpen) return

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, onClose])

  if (!isOpen) return null

  return (
    <div
      className="fixed inset-0 bg-black/50 flex items-center justify-center z-1000"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-neutral-800 rounded-lg w-[90%] max-w-125 max-h-[90vh] flex flex-col shadow-[0_4px_12px_rgba(0,0,0,0.15)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex justify-between items-center p-5 border-b border-neutral-200 dark:border-neutral-700">
          <h2 className="m-0 text-xl font-semibold text-neutral-900 dark:text-neutral-100">
            Settings
          </h2>
          <button
            className="bg-transparent border-none text-[28px] cursor-pointer text-neutral-600 dark:text-neutral-400 p-0 w-8 h-8 flex items-center justify-center rounded hover:bg-neutral-100 dark:hover:bg-neutral-700"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <div className="p-5 overflow-y-auto">
          <div className="mb-6">
            <label
              htmlFor="font-family"
              className="block mb-2 font-medium text-sm text-neutral-700 dark:text-neutral-300"
            >
              Font Family
            </label>
            <input
              id="font-family"
              type="text"
              value={settings.fontFamily.replace(/"/g, '')}
              onChange={(e) => onUpdateSettings({ fontFamily: `"${e.target.value}"` })}
              placeholder="Menlo, Monaco, Courier New"
              className="w-full px-3 py-2 border border-neutral-300 dark:border-neutral-600 rounded text-sm bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-blue-600 dark:focus:border-blue-400"
            />
          </div>

          <div className="mb-6">
            <label
              htmlFor="font-size"
              className="block mb-2 font-medium text-sm text-neutral-700 dark:text-neutral-300"
            >
              Font Size (px)
            </label>
            <input
              id="font-size"
              type="number"
              min="8"
              max="72"
              value={settings.fontSize}
              onChange={(e) => onUpdateSettings({ fontSize: Number(e.target.value) })}
              className="w-full px-3 py-2 border border-neutral-300 dark:border-neutral-600 rounded text-sm bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-blue-600 dark:focus:border-blue-400"
            />
          </div>

          <div className="mb-6">
            <label
              htmlFor="line-height"
              className="block mb-2 font-medium text-sm text-neutral-700 dark:text-neutral-300"
            >
              Line Height
            </label>
            <input
              id="line-height"
              type="number"
              min="1.0"
              max="3.0"
              step="0.1"
              value={settings.lineHeight}
              onChange={(e) => onUpdateSettings({ lineHeight: Number(e.target.value) })}
              className="w-full px-3 py-2 border border-neutral-300 dark:border-neutral-600 rounded text-sm bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-blue-600 dark:focus:border-blue-400"
            />
          </div>

          <div className="mb-6">
            <label
              htmlFor="theme-mode"
              className="block mb-2 font-medium text-sm text-neutral-700 dark:text-neutral-300"
            >
              Theme
            </label>
            <select
              id="theme-mode"
              value={themeMode}
              onChange={(e) => onUpdateThemeMode(e.target.value as ThemeMode)}
              className="w-full px-3 py-2 border border-neutral-300 dark:border-neutral-600 rounded text-sm bg-white dark:bg-neutral-900 text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-blue-600 dark:focus:border-blue-400"
            >
              <option value="system">System</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </div>

          <NoteHotkeySetting />

          <div>
            <h3 className="mb-3 font-medium text-sm text-neutral-700 dark:text-neutral-300">
              Keyboard Shortcuts
            </h3>
            <div className="text-xs text-neutral-600 dark:text-neutral-400 space-y-1.5">
              {[
                ['See "Floating Note Hotkey"', 'Toggle floating note (global)'],
                [
                  isMac ? '⌘+= / ⌘+- / ⌘+0' : 'Ctrl+= / Ctrl+- / Ctrl+0',
                  'Zoom in / out / reset (in floating note)',
                ],
                [isMac ? '⌘+Shift+U' : 'Ctrl+Shift+U', 'Checkbox picker'],
                [isMac ? '⌘+Shift+L' : 'Ctrl+Shift+L', 'Toggle list ↔ checkbox'],
                [isMac ? '⌘+Enter' : 'Ctrl+Enter', 'Toggle checkbox & move to next sibling'],
                [isMac ? '⌘+F' : 'Ctrl+F', 'Find'],
                [isMac ? '⌘+R' : 'Ctrl+R', 'Find & Replace'],
                [isMac ? '⌘+-' : 'Ctrl+-', 'Fold list at cursor'],
                [isMac ? '⌘+=' : 'Ctrl+=', 'Unfold list at cursor'],
                [isMac ? '⌘+Shift+-' : 'Ctrl+Shift+-', 'Fold all children'],
                [isMac ? '⌘+Shift+=' : 'Ctrl+Shift+=', 'Unfold all children'],
                ['Click list bullet', 'Fold / unfold list item'],
                [
                  isMac ? '⌥+Click list bullet' : 'Alt+Click list bullet',
                  'Fold / unfold with all children',
                ],
                ['Backspace (on list/quote prefix)', 'Smart delete list/blockquote prefix'],
                [isMac ? '⌘+Delete' : 'Ctrl+Delete', 'Clear list item body'],
                [isMac ? '⌘+Shift+Delete' : 'Ctrl+Shift+Delete', 'Delete list item line'],
                [isMac ? '⌘+Shift+A' : 'Ctrl+Shift+A', 'Smart select line (list-aware)'],
                // Mac でも Control キー(⌘+A は全選択のまま)
                ['Ctrl+A', 'Smart line start (list-aware Home)'],
                ['↓ / ↑', 'Move list item down / up'],
                ['→ / ←', 'Indent / Outdent list items'],
                ['Tab / Shift+Tab', 'Indent / Outdent list items'],
                [isMac ? '⌘+[' : 'Ctrl+[', 'Navigate back'],
                [isMac ? '⌘+]' : 'Ctrl+]', 'Navigate forward'],
                [isMac ? '⌘+Click' : 'Ctrl+Click', 'Open URL link'],
              ].map(([key, desc]) => (
                <div key={key} className="flex justify-between gap-4">
                  <kbd className="shrink-0 font-mono text-neutral-800 dark:text-neutral-200">
                    {key}
                  </kbd>
                  <span className="text-right">{desc}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
