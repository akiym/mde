import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'

import { SettingsPanel } from './SettingsPanel'

vi.mock('../platform', async () => {
  const { createFakePlatform } = await import('../platform/fake')
  const { DEFAULT_NOTE_HOTKEY, MENU_EVENTS } = await import('../platform/types')
  return { platform: createFakePlatform(), DEFAULT_NOTE_HOTKEY, MENU_EVENTS }
})

const defaultProps = {
  isOpen: true,
  onClose: vi.fn(),
  settings: { fontFamily: '"Menlo"', fontSize: 18, lineHeight: 1.3 },
  onUpdateSettings: vi.fn(),
  themeMode: 'system' as const,
  onUpdateThemeMode: vi.fn(),
}

describe('SettingsPanel', () => {
  it('閉じている場合は何も表示しない', () => {
    const { container } = render(<SettingsPanel {...defaultProps} isOpen={false} />)

    expect(container).toBeEmptyDOMElement()
  })

  it('開いている場合はタイトルを表示する', () => {
    render(<SettingsPanel {...defaultProps} />)

    expect(screen.getByText('Settings')).toBeInTheDocument()
  })

  it('フォントファミリーを引用符なしで表示する', () => {
    render(<SettingsPanel {...defaultProps} />)

    expect(screen.getByLabelText('Font Family')).toHaveValue('Menlo')
  })

  it('フォントファミリーを引用符付きで通知する', () => {
    const onUpdateSettings = vi.fn()
    render(<SettingsPanel {...defaultProps} onUpdateSettings={onUpdateSettings} />)

    fireEvent.change(screen.getByLabelText('Font Family'), { target: { value: 'Monaco' } })

    expect(onUpdateSettings).toHaveBeenCalledWith({ fontFamily: '"Monaco"' })
  })

  it('フォントサイズを数値で通知する', () => {
    const onUpdateSettings = vi.fn()
    render(<SettingsPanel {...defaultProps} onUpdateSettings={onUpdateSettings} />)

    fireEvent.change(screen.getByLabelText('Font Size (px)'), { target: { value: '24' } })

    expect(onUpdateSettings).toHaveBeenCalledWith({ fontSize: 24 })
  })

  it('行高さを数値で通知する', () => {
    const onUpdateSettings = vi.fn()
    render(<SettingsPanel {...defaultProps} onUpdateSettings={onUpdateSettings} />)

    fireEvent.change(screen.getByLabelText('Line Height'), { target: { value: '1.8' } })

    expect(onUpdateSettings).toHaveBeenCalledWith({ lineHeight: 1.8 })
  })

  it('テーマの変更を通知する', () => {
    const onUpdateThemeMode = vi.fn()
    render(<SettingsPanel {...defaultProps} onUpdateThemeMode={onUpdateThemeMode} />)

    fireEvent.change(screen.getByLabelText('Theme'), { target: { value: 'dark' } })

    expect(onUpdateThemeMode).toHaveBeenCalledWith('dark')
  })

  it('閉じるボタンでonCloseが呼ばれる', () => {
    const onClose = vi.fn()
    render(<SettingsPanel {...defaultProps} onClose={onClose} />)

    fireEvent.click(screen.getByText('×'))

    expect(onClose).toHaveBeenCalled()
  })

  it('背景をクリックするとonCloseが呼ばれる', () => {
    const onClose = vi.fn()
    const { container } = render(<SettingsPanel {...defaultProps} onClose={onClose} />)

    fireEvent.click(container.firstChild as HTMLElement)

    expect(onClose).toHaveBeenCalled()
  })

  it('パネル本体をクリックしてもonCloseは呼ばれない', () => {
    const onClose = vi.fn()
    render(<SettingsPanel {...defaultProps} onClose={onClose} />)

    fireEvent.click(screen.getByText('Settings'))

    expect(onClose).not.toHaveBeenCalled()
  })

  it('Escapeキーで閉じる', () => {
    const onClose = vi.fn()
    render(<SettingsPanel {...defaultProps} onClose={onClose} />)

    fireEvent.keyDown(document, { key: 'Escape' })

    expect(onClose).toHaveBeenCalled()
  })

  it('閉じている場合はEscapeキーに反応しない', () => {
    const onClose = vi.fn()
    render(<SettingsPanel {...defaultProps} isOpen={false} onClose={onClose} />)

    fireEvent.keyDown(document, { key: 'Escape' })

    expect(onClose).not.toHaveBeenCalled()
  })

  it('キーマップのヘルプを一覧表示する', () => {
    render(<SettingsPanel {...defaultProps} />)

    expect(screen.getByText('Keyboard Shortcuts')).toBeInTheDocument()
    expect(screen.getByText('Checkbox picker')).toBeInTheDocument()
    expect(screen.getByText('Find')).toBeInTheDocument()
    expect(screen.getByText('Move list item down / up')).toBeInTheDocument()
  })

  it('Floating Note Hotkey の項目がある', async () => {
    render(<SettingsPanel {...defaultProps} />)

    expect(await screen.findByLabelText('Floating Note Hotkey')).toHaveValue('Ctrl+Shift+D')
  })

  it('ショートカット一覧に Toggle floating note (global) がある', async () => {
    render(<SettingsPanel {...defaultProps} />)

    expect(screen.getByText('Toggle floating note (global)')).toBeInTheDocument()
    await screen.findByDisplayValue('Ctrl+Shift+D')
  })
})
