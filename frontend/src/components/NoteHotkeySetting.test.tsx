import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { FakePlatform } from '../platform/fake'

import { platform } from '../platform'
import { NoteHotkeySetting } from './NoteHotkeySetting'

vi.mock('../platform', async () => {
  const { createFakePlatform } = await import('../platform/fake')
  const { DEFAULT_NOTE_HOTKEY, MENU_EVENTS } = await import('../platform/types')
  return { platform: createFakePlatform(), DEFAULT_NOTE_HOTKEY, MENU_EVENTS }
})

const fake = platform as FakePlatform

beforeEach(() => {
  fake.noteHotkeySets.length = 0
  fake.config.noteHotkey = undefined
  fake.config.noteHotkeyError = undefined
  fake.config.setNoteHotkeyError = undefined
  fake.clearNoteHotkeyOverride()
})

async function renderSetting() {
  render(<NoteHotkeySetting />)
  const input = await screen.findByLabelText('Floating Note Hotkey')
  await waitFor(() => expect(input).toHaveValue(fake.config.noteHotkey ?? 'Ctrl+Shift+D'))
  return input
}

describe('NoteHotkeySetting', () => {
  it('現在のホットキーを表示する', async () => {
    const input = await renderSetting()
    expect(input).toHaveValue('Ctrl+Shift+D')
  })

  it('無効なら Disabled と表示する', async () => {
    fake.config.noteHotkey = ''
    const input = await renderSetting()
    expect(input).toHaveValue('')
    expect(input).toHaveAttribute('placeholder', 'Disabled')
  })

  it('キーの組み合わせを押すと設定する', async () => {
    const input = await renderSetting()
    fireEvent.keyDown(input, { code: 'KeyN', ctrlKey: true, altKey: true })
    await waitFor(() => expect(input).toHaveValue('Ctrl+Alt+N'))
    expect(fake.noteHotkeySets).toHaveLength(1)
  })

  it('使えないキーは送らない', async () => {
    const input = await renderSetting()
    fireEvent.keyDown(input, { code: 'KeyD' })
    fireEvent.keyDown(input, { code: 'ShiftLeft', shiftKey: true })
    expect(fake.noteHotkeySets).toEqual([])
  })

  it('登録に失敗したらエラーを出して元の値のままにする', async () => {
    const input = await renderSetting()
    fake.config.setNoteHotkeyError = 'in use'
    fireEvent.keyDown(input, { code: 'KeyN', ctrlKey: true, altKey: true })
    expect(await screen.findByRole('alert')).toHaveTextContent('in use')
    expect(input).toHaveValue('Ctrl+Shift+D')
  })

  it('起動時に登録できていなければエラーを出す', async () => {
    fake.config.noteHotkeyError = 'rejected'
    render(<NoteHotkeySetting />)
    expect(await screen.findByRole('alert')).toHaveTextContent('rejected')
  })

  it('Reset で既定に戻す', async () => {
    await renderSetting()
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }))
    await waitFor(() => expect(fake.noteHotkeySets).toEqual(['Ctrl+Shift+D']))
    await screen.findByDisplayValue('Ctrl+Shift+D')
  })

  it('Disable で無効にする', async () => {
    const input = await renderSetting()
    fireEvent.click(screen.getByRole('button', { name: 'Disable' }))
    await waitFor(() => expect(fake.noteHotkeySets).toEqual(['']))
    await waitFor(() => expect(input).toHaveValue(''))
  })

  it('捕まえた組み合わせは外へ伝えない', async () => {
    const onKeyDown = vi.fn()
    render(
      <div onKeyDown={onKeyDown}>
        <NoteHotkeySetting />
      </div>,
    )
    const input = await screen.findByLabelText('Floating Note Hotkey')
    await waitFor(() => expect(input).toHaveValue('Ctrl+Shift+D'))
    fireEvent.keyDown(input, { code: 'KeyN', ctrlKey: true, altKey: true })
    await waitFor(() => expect(input).toHaveValue('Ctrl+Alt+N'))
    expect(onKeyDown).not.toHaveBeenCalled()
  })
})
