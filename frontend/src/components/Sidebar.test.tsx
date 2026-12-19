import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'

import type { DirectoryEntry, FileEntry } from '../hooks/useSidebar'

import { Sidebar } from './Sidebar'

const rootEntry: DirectoryEntry = {
  path: '/notes',
  name: 'notes',
  children: [],
  isExpanded: true,
  fileCount: 1,
  hasSubdirectories: false,
}

const file: FileEntry = {
  path: '/notes/a.md',
  name: 'a.md',
  title: 'Alpha',
  preview: 'preview text',
  modifiedAt: 0,
}

const defaultProps = {
  windowLabel: 'main',
  rootEntry,
  files: [file],
  selectedDir: null as string | null,
  selectedFile: null as string | null,
  onSelectDirectory: vi.fn(),
  onSelectFile: vi.fn(),
  onToggleDirectoryExpanded: vi.fn(),
  onOpenFolder: vi.fn(),
}

beforeEach(() => {
  localStorage.clear()
})

const WIDTHS_KEY = 'mde-sidebar-widths_main'

function pane(name: string) {
  return screen.getByTestId(`sidebar-${name}`)
}

function handle(name: string) {
  return screen.getByRole('separator', { name })
}

function drag(el: HTMLElement, from: number, to: number) {
  fireEvent.pointerDown(el, { clientX: from, pointerId: 1, button: 0 })
  fireEvent.pointerMove(el, { clientX: to, pointerId: 1 })
  fireEvent.pointerUp(el, { clientX: to, pointerId: 1 })
}

describe('Sidebar', () => {
  it('ディレクトリツリーとファイル一覧を並べて表示する', () => {
    render(<Sidebar {...defaultProps} />)

    expect(screen.getByText('notes')).toBeInTheDocument()
    expect(screen.getByText('Alpha')).toBeInTheDocument()
  })

  it('ルートがない場合はフォルダを開くボタンを表示する', () => {
    render(<Sidebar {...defaultProps} rootEntry={null} />)

    expect(screen.getByText('Open Folder...')).toBeInTheDocument()
  })

  it('ファイルの選択をそのまま通知する', () => {
    const onSelectFile = vi.fn()
    render(<Sidebar {...defaultProps} onSelectFile={onSelectFile} />)

    fireEvent.click(screen.getByText('Alpha'))

    expect(onSelectFile).toHaveBeenCalledWith('/notes/a.md')
  })

  it('ディレクトリの選択をそのまま通知する', () => {
    const onSelectDirectory = vi.fn()
    render(<Sidebar {...defaultProps} onSelectDirectory={onSelectDirectory} />)

    fireEvent.click(screen.getByText('notes'))

    expect(onSelectDirectory).toHaveBeenCalledWith('/notes')
  })

  it('既定ではディレクトリ一覧 176px・ファイル一覧 256px で表示する', () => {
    render(<Sidebar {...defaultProps} />)

    expect(pane('directories')).toHaveStyle({ width: '176px' })
    expect(pane('files')).toHaveStyle({ width: '256px' })
  })

  it('ディレクトリ一覧のハンドルをドラッグすると幅が変わる', () => {
    render(<Sidebar {...defaultProps} />)

    drag(handle('Resize directories'), 176, 236)

    expect(pane('directories')).toHaveStyle({ width: '236px' })
    expect(pane('files')).toHaveStyle({ width: '256px' })
  })

  it('ファイル一覧のハンドルをドラッグすると幅が変わる', () => {
    render(<Sidebar {...defaultProps} />)

    drag(handle('Resize files'), 432, 392)

    expect(pane('directories')).toHaveStyle({ width: '176px' })
    expect(pane('files')).toHaveStyle({ width: '216px' })
  })

  it('pointerDown せずに pointerMove しても幅は変わらない', () => {
    render(<Sidebar {...defaultProps} />)

    fireEvent.pointerMove(handle('Resize directories'), { clientX: 400, pointerId: 1 })

    expect(pane('directories')).toHaveStyle({ width: '176px' })
  })

  it('幅は 120px 未満にならない', () => {
    render(<Sidebar {...defaultProps} />)

    drag(handle('Resize directories'), 176, 0)

    expect(pane('directories')).toHaveStyle({ width: '120px' })
  })

  it('幅は 600px を超えない', () => {
    render(<Sidebar {...defaultProps} />)

    drag(handle('Resize files'), 432, 2000)

    expect(pane('files')).toHaveStyle({ width: '600px' })
  })

  it('幅をウィンドウごとの localStorage に保存する', () => {
    render(<Sidebar {...defaultProps} />)

    drag(handle('Resize directories'), 176, 236)

    expect(JSON.parse(localStorage.getItem(WIDTHS_KEY)!)).toEqual({ directories: 236, files: 256 })
  })

  it('保存された幅で表示する', () => {
    localStorage.setItem(WIDTHS_KEY, JSON.stringify({ directories: 300, files: 200 }))

    render(<Sidebar {...defaultProps} />)

    expect(pane('directories')).toHaveStyle({ width: '300px' })
    expect(pane('files')).toHaveStyle({ width: '200px' })
  })

  it('ハンドルをダブルクリックすると既定の幅に戻る', () => {
    localStorage.setItem(WIDTHS_KEY, JSON.stringify({ directories: 300, files: 200 }))
    render(<Sidebar {...defaultProps} />)

    fireEvent.doubleClick(handle('Resize files'))

    expect(pane('directories')).toHaveStyle({ width: '300px' })
    expect(pane('files')).toHaveStyle({ width: '256px' })
  })

  it('ドラッグ中だけ body に resizing クラスが付く', () => {
    render(<Sidebar {...defaultProps} />)
    const el = handle('Resize directories')

    fireEvent.pointerDown(el, { clientX: 176, pointerId: 1, button: 0 })
    expect(document.body).toHaveClass('sidebar-resizing')

    fireEvent.pointerUp(el, { clientX: 176, pointerId: 1 })
    expect(document.body).not.toHaveClass('sidebar-resizing')
  })
})
