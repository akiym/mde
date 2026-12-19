import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import { SettingsPanel } from './SettingsPanel'

vi.mock('../platform', async () => {
  const { createFakePlatform } = await import('../platform/fake')
  const { DEFAULT_NOTE_HOTKEY, MENU_EVENTS } = await import('../platform/types')
  return { platform: createFakePlatform(), DEFAULT_NOTE_HOTKEY, MENU_EVENTS }
})

// SettingsPanel は読み込んだときに Mac かどうかを決めるので、import より先に差し替える
vi.hoisted(() => {
  Object.defineProperty(navigator, 'platform', { value: 'MacIntel', configurable: true })
})

const props = {
  isOpen: true,
  onClose: vi.fn(),
  settings: { fontFamily: '"Menlo"', fontSize: 18, lineHeight: 1.3 },
  onUpdateSettings: vi.fn(),
  themeMode: 'system' as const,
  onUpdateThemeMode: vi.fn(),
}

const keyOf = (description: string) =>
  screen.getByText(description).parentElement?.querySelector('kbd')?.textContent

describe('SettingsPanel（Mac）', () => {
  it('Smart line start は Ctrl+A と表示する（割り当ては Ctrl-a で、⌘+A は全選択のまま）', () => {
    render(<SettingsPanel {...props} />)

    expect(keyOf('Smart line start (list-aware Home)')).toBe('Ctrl+A')
  })

  it('Mod の割り当ては ⌘ で表示する', () => {
    render(<SettingsPanel {...props} />)

    expect(keyOf('Checkbox picker')).toBe('⌘+Shift+U')
  })

  it('Floating Note Hotkey の項目とグローバルの一覧がある', async () => {
    render(<SettingsPanel {...props} />)

    expect(await screen.findByLabelText('Floating Note Hotkey')).toBeInTheDocument()
    expect(keyOf('Toggle floating note (global)')).toBe('See "Floating Note Hotkey"')
  })
})
