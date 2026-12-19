import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'

import type { DirectoryEntry } from '../hooks/useSidebar'

import { DirectoryTree } from './DirectoryTree'

const createEntry = (overrides: Partial<DirectoryEntry> = {}): DirectoryEntry => ({
  path: '/notes',
  name: 'notes',
  children: [],
  isExpanded: false,
  fileCount: 0,
  hasSubdirectories: false,
  ...overrides,
})

const child = createEntry({ path: '/notes/a', name: 'a', fileCount: 3 })

const defaultProps = {
  rootEntry: null as DirectoryEntry | null,
  selectedDir: null as string | null,
  onSelectDirectory: vi.fn(),
  onToggleDirectoryExpanded: vi.fn(),
  onOpenFolder: vi.fn(),
}

function rowOf(name: string): HTMLElement {
  return screen.getByText(name).closest('div')!
}

describe('DirectoryTree', () => {
  it('ルートがない場合はフォルダを開くボタンを表示する', () => {
    render(<DirectoryTree {...defaultProps} />)

    expect(screen.getByText('Open Folder...')).toBeInTheDocument()
  })

  it('フォルダを開くボタンでコールバックが呼ばれる', () => {
    const onOpenFolder = vi.fn()
    render(<DirectoryTree {...defaultProps} onOpenFolder={onOpenFolder} />)

    fireEvent.click(screen.getByText('Open Folder...'))

    expect(onOpenFolder).toHaveBeenCalled()
  })

  it('ルートの名前とファイル数を表示する', () => {
    render(<DirectoryTree {...defaultProps} rootEntry={createEntry({ fileCount: 7 })} />)

    expect(screen.getByText('notes')).toBeInTheDocument()
    expect(screen.getByText('7')).toBeInTheDocument()
  })

  it('展開されている場合だけ子を表示する', () => {
    const collapsed = createEntry({ hasSubdirectories: true, isExpanded: false, children: [child] })
    const { rerender } = render(<DirectoryTree {...defaultProps} rootEntry={collapsed} />)
    expect(screen.queryByText('a')).not.toBeInTheDocument()

    rerender(<DirectoryTree {...defaultProps} rootEntry={{ ...collapsed, isExpanded: true }} />)

    expect(screen.getByText('a')).toBeInTheDocument()
  })

  it('ディレクトリをクリックすると選択コールバックが呼ばれる', () => {
    const onSelectDirectory = vi.fn()
    render(
      <DirectoryTree
        {...defaultProps}
        rootEntry={createEntry()}
        onSelectDirectory={onSelectDirectory}
      />,
    )

    fireEvent.click(rowOf('notes'))

    expect(onSelectDirectory).toHaveBeenCalledWith('/notes')
  })

  it('三角をクリックすると展開だけが切り替わり選択は起きない', () => {
    const onSelectDirectory = vi.fn()
    const onToggleDirectoryExpanded = vi.fn()
    render(
      <DirectoryTree
        {...defaultProps}
        rootEntry={createEntry({ hasSubdirectories: true })}
        onSelectDirectory={onSelectDirectory}
        onToggleDirectoryExpanded={onToggleDirectoryExpanded}
      />,
    )

    fireEvent.click(rowOf('notes').querySelector('button')!)

    expect(onToggleDirectoryExpanded).toHaveBeenCalledWith('/notes')
    expect(onSelectDirectory).not.toHaveBeenCalled()
  })

  it('サブディレクトリがない場合は三角を表示しない', () => {
    render(<DirectoryTree {...defaultProps} rootEntry={createEntry()} />)

    expect(rowOf('notes').querySelector('button')).toBeNull()
  })

  it('選択中のディレクトリを強調する', () => {
    render(<DirectoryTree {...defaultProps} rootEntry={createEntry()} selectedDir="/notes" />)

    expect(rowOf('notes').className).toContain('bg-blue-500/20')
  })
})
