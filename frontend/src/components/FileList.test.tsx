import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'

import type { FileEntry } from '../hooks/useSidebar'

import { FileList, formatDate } from './FileList'

const createFile = (overrides: Partial<FileEntry> = {}): FileEntry => ({
  path: '/notes/a.md',
  name: 'a.md',
  title: 'Alpha',
  preview: 'first line of alpha',
  modifiedAt: 0,
  ...overrides,
})

describe('formatDate', () => {
  it('年月日と時分をゼロ埋めして表示する', () => {
    const timestamp = new Date(2026, 0, 2, 3, 4).getTime()

    expect(formatDate(timestamp)).toBe('2026/01/02 03:04')
  })

  it('タイムスタンプが0の場合は空文字を返す', () => {
    expect(formatDate(0)).toBe('')
  })
})

describe('FileList', () => {
  const defaultProps = {
    files: [
      createFile(),
      createFile({ path: '/notes/b.md', name: 'b.md', title: 'Beta', preview: 'beta preview' }),
    ],
    selectedFile: null,
    onSelectFile: vi.fn(),
  }

  it('ファイルの一覧を表示する', () => {
    render(<FileList {...defaultProps} />)

    expect(screen.getByText('Alpha')).toBeInTheDocument()
    expect(screen.getByText('Beta')).toBeInTheDocument()
  })

  it('タイトルの部分一致で絞り込む', () => {
    render(<FileList {...defaultProps} />)

    fireEvent.change(screen.getByPlaceholderText('Search...'), { target: { value: 'lph' } })

    expect(screen.getByText('Alpha')).toBeInTheDocument()
    expect(screen.queryByText('Beta')).not.toBeInTheDocument()
  })

  it('大文字小文字を区別せずに絞り込む', () => {
    render(<FileList {...defaultProps} />)

    fireEvent.change(screen.getByPlaceholderText('Search...'), { target: { value: 'BETA' } })

    expect(screen.getByText('Beta')).toBeInTheDocument()
    expect(screen.queryByText('Alpha')).not.toBeInTheDocument()
  })

  it('ファイル名とプレビューでも絞り込む', () => {
    render(<FileList {...defaultProps} />)
    const input = screen.getByPlaceholderText('Search...')

    fireEvent.change(input, { target: { value: 'b.md' } })
    expect(screen.getByText('Beta')).toBeInTheDocument()

    fireEvent.change(input, { target: { value: 'first line' } })
    expect(screen.getByText('Alpha')).toBeInTheDocument()
  })

  it('一致するファイルがない場合はNo resultsを表示する', () => {
    render(<FileList {...defaultProps} />)

    fireEvent.change(screen.getByPlaceholderText('Search...'), { target: { value: 'zzz' } })

    expect(screen.getByText('No results')).toBeInTheDocument()
  })

  it('ファイルが1件もない場合はNo filesを表示する', () => {
    render(<FileList {...defaultProps} files={[]} />)

    expect(screen.getByText('No files')).toBeInTheDocument()
  })

  it('クリックするとonSelectFileにパスを渡す', () => {
    const onSelectFile = vi.fn()
    render(<FileList {...defaultProps} onSelectFile={onSelectFile} />)

    fireEvent.click(screen.getByText('Beta'))

    expect(onSelectFile).toHaveBeenCalledWith('/notes/b.md')
  })
})
