import type { EditorStatus } from '@akiym/mde-editor'

import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'

import { StatusBar } from './StatusBar'

const createStatusBar = (overrides: Partial<EditorStatus> = {}): EditorStatus => ({
  line: 1,
  column: 1,
  totalLines: 1,
  totalBytes: 0,
  checkboxTotal: 0,
  checkboxChecked: 0,
  checkboxTodo: 0,
  checkboxWarning: 0,
  ...overrides,
})

const defaultProps = {
  isDark: false,
  currentFilePath: null,
  statusBar: createStatusBar(),
  autoSave: false,
  onToggleAutoSave: vi.fn(),
}

describe('StatusBar', () => {
  it('ファイルパスがない場合はUntitledを表示する', () => {
    render(<StatusBar {...defaultProps} />)

    expect(screen.getByText('Untitled')).toBeInTheDocument()
  })

  it('ファイルパスを表示する', () => {
    render(<StatusBar {...defaultProps} currentFilePath="/notes/a.md" />)

    expect(screen.getByText('/notes/a.md')).toBeInTheDocument()
  })

  it('カーソル位置を行:桁で表示する', () => {
    render(<StatusBar {...defaultProps} statusBar={createStatusBar({ line: 12, column: 34 })} />)

    expect(screen.getByText('12:34')).toBeInTheDocument()
  })

  it('行数とバイト数を表示する', () => {
    render(
      <StatusBar
        {...defaultProps}
        statusBar={createStatusBar({ totalLines: 42, totalBytes: 2048 })}
      />,
    )

    expect(screen.getByText('42 lines, 2.0 KB')).toBeInTheDocument()
  })

  it('チェックボックスがない場合は集計を表示しない', () => {
    render(<StatusBar {...defaultProps} />)

    expect(screen.queryByText('0/0')).not.toBeInTheDocument()
  })

  it('チェックボックスの完了数と総数を表示する', () => {
    render(
      <StatusBar
        {...defaultProps}
        statusBar={createStatusBar({ checkboxTotal: 5, checkboxChecked: 2 })}
      />,
    )

    expect(screen.getByText('2/5')).toBeInTheDocument()
  })

  it('TODOと警告の件数を表示する', () => {
    render(
      <StatusBar
        {...defaultProps}
        statusBar={createStatusBar({
          checkboxTotal: 5,
          checkboxChecked: 1,
          checkboxTodo: 3,
          checkboxWarning: 1,
        })}
      />,
    )

    expect(screen.getByText('3')).toBeInTheDocument()
    expect(screen.getByText('1')).toBeInTheDocument()
  })

  it('TODOと警告が0件ならアイコンを表示しない', () => {
    const { container } = render(
      <StatusBar
        {...defaultProps}
        statusBar={createStatusBar({ checkboxTotal: 2, checkboxChecked: 2 })}
      />,
    )

    // 自動保存アイコンとチェックボックスアイコンだけが残る
    expect(container.querySelectorAll('svg')).toHaveLength(2)
    expect(screen.getByText('2/2')).toBeInTheDocument()
  })

  it('TODOと警告があるとそれぞれのアイコンを追加する', () => {
    const { container } = render(
      <StatusBar
        {...defaultProps}
        statusBar={createStatusBar({
          checkboxTotal: 5,
          checkboxChecked: 1,
          checkboxTodo: 3,
          checkboxWarning: 1,
        })}
      />,
    )

    expect(container.querySelectorAll('svg')).toHaveLength(4)
  })

  it('自動保存の状態をタイトルに出す', () => {
    const { rerender } = render(<StatusBar {...defaultProps} autoSave={false} />)
    expect(screen.getByTitle('Auto Save: OFF')).toBeInTheDocument()

    rerender(<StatusBar {...defaultProps} autoSave={true} />)
    expect(screen.getByTitle('Auto Save: ON')).toBeInTheDocument()
  })

  it('自動保存ボタンをクリックするとコールバックが呼ばれる', () => {
    const onToggleAutoSave = vi.fn()
    render(<StatusBar {...defaultProps} onToggleAutoSave={onToggleAutoSave} />)

    fireEvent.click(screen.getByTitle('Auto Save: OFF'))

    expect(onToggleAutoSave).toHaveBeenCalled()
  })
})
